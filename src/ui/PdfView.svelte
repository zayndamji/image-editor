<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Drawn } from '../engine/pdf-read';
  import { numberPlace, numberText, shownSize, toShown, watermarkSize, type Mark } from '../lib/pdf-marks';
  import { pdfs, type PdfFile } from './pdfs.svelte';

  let { file }: { file: PdfFile } = $props();
  let width = $state(0), height = $state(0), svg = $state<SVGSVGElement>();
  const at = $derived(Math.min(file.page, file.state.pages.length - 1)), page = $derived(file.state.pages[at]);
  const source = $derived(file.sources[page.src]), info = $derived(source.reader.pages[page.index]);
  const turn = $derived((info.rotate + page.turn) % 360), size = $derived(shownSize(info.box, turn));
  /** Screen pixels for each point. */
  const scale = $derived(Math.max(0.05, Math.min((width - 32) / size[0], (height - 32) / size[1], 2)));
  const marks = $derived((file.state.marks ?? []).filter((m) => m.page === page.id));
  const annotating = $derived(pdfs.tool === 'annotate'), redacting = $derived(pdfs.tool === 'hide');
  const covers = $derived((file.state.covers ?? []).filter((c) => c.page === page.id).map((c) => {
    const [a, b] = shown(c.box[0], c.box[1]), [d, e] = shown(c.box[2], c.box[3]);
    return { id: c.id, x: Math.min(a, d), y: Math.min(b, e), w: Math.abs(d - a), h: Math.abs(e - b) };
  }));
  // A new function only when the picture would differ, so editing marks doesn't draw the page again.
  const paint = $derived.by(() => {
    const reader = source.reader, index = page.index, by = page.turn, pixels = scale * Math.min(2, devicePixelRatio), answers = file.answers(page.src);
    return (canvas: HTMLCanvasElement) => {
      let drawn: Drawn | undefined, stopped = false;
      reader.fill(answers).then(() => {
        if (stopped) return;
        drawn = reader.draw(index, canvas, pixels, by);
        return drawn.done;
      }).catch(() => {});
      return () => { stopped = true; drawn?.stop(); };
    };
  });

  const urls = new Map<Uint8Array, string>();
  const url = (bytes: Uint8Array) => urls.get(bytes) ?? urls.set(bytes, URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]))).get(bytes)!;
  onDestroy(() => { for (const u of urls.values()) URL.revokeObjectURL(u); });

  const shown = (x: number, y: number) => toShown(info.box, turn, x, y);
  const spot = (e: PointerEvent): [number, number] => {
    const r = svg!.getBoundingClientRect();
    return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
  };
  let box = $state.raw<[number, number, number, number] | null>(null);
  /** The text being typed over, right on the page. */
  let editing = $state<number | null>(null);
  let sketch = $state.raw<number[]>([]), drag = $state.raw<{ id: number; from: [number, number]; by: [number, number] } | null>(null);
  function down(e: PointerEvent) {
    if (redacting && !e.button && !(e.target as Element).closest('[data-cover]')) {
      const [u, v] = spot(e);
      box = [u, v, u, v];
      svg!.setPointerCapture(e.pointerId);
      return;
    }
    if (!annotating || e.button) return;
    const [u, v] = spot(e), id = Number((e.target as Element).closest('[data-mark]')?.getAttribute('data-mark'));
    if (pdfs.pen.mode === 'draw') { file.picked = null; sketch = [u, v]; }
    else if (id) { file.picked = id; drag = { id, from: [u, v], by: [0, 0] }; }
    // A click elsewhere lets go of what was selected, and adds nothing.
    else if (marks.some((m) => m.id === file.picked)) return void (file.picked = null);
    else return pdfs.place(file, u, v);
    svg!.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (box) box = [box[0], box[1], ...spot(e)];
    else if (sketch.length) sketch = [...sketch, ...spot(e)];
    else if (drag) { const [u, v] = spot(e); drag = { ...drag, by: [u - drag.from[0], v - drag.from[1]] }; }
  }
  function up() {
    // A click without a drag makes no box.
    if (box) { if (Math.abs(box[2] - box[0]) > 2 && Math.abs(box[3] - box[1]) > 2) file.addCover(...box); }
    else if (sketch.length) pdfs.addLine(file, sketch);
    else if (drag && (drag.by[0] || drag.by[1])) file.moveMark(drag.id, ...drag.by);
    sketch = []; drag = box = null;
  }
  function coverKeys(e: KeyboardEvent, id: number) {
    const step = e.altKey ? 1 : 5;
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (by) { e.preventDefault(); if (e.shiftKey) file.moveCover(id, 0, 0, ...by); else file.moveCover(id, ...by, 0, 0); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); file.removeCover(id); }
  }
  function keys(e: KeyboardEvent, mark: Mark) {
    const step = e.shiftKey ? 10 : 1;
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (by) { e.preventDefault(); file.moveMark(mark.id, ...by); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); file.removeMark(mark.id); }
  }
  /** Keys for the selected thing when the focus is on nothing in particular. */
  function anyKeys(e: KeyboardEvent) {
    const picked = annotating && !e.defaultPrevented ? marks.find((m) => m.id === file.picked) : null;
    if (!picked) return;
    if (e.key === 'Escape') file.picked = null;
    else if (e.target === document.body) keys(e, picked);
  }
  function edit() {
    const picked = marks.find((m) => m.id === file.picked);
    if (annotating && pdfs.pen.mode !== 'draw' && picked?.kind === 'text') editing = picked.id;
  }
  function done() {
    const m = marks.find((m) => m.id === editing);
    editing = null;
    if (m?.kind === 'text' && !m.text.trim()) file.removeMark(m.id);
  }
  const name = (m: Mark) => (m.kind === 'text' ? `Text: ${m.text}` : m.kind === 'draw' ? 'Drawing' : 'Picture');
  const pathOf = (points: number[]) => points.reduce((d, v, i) => (i % 2 ? d : `${d}${i ? 'L' : 'M'}${v} ${points[i + 1]}`), '') + (points.length === 2 ? 'l0.01 0' : '');
  const linePath = (points: number[]) => pathOf(points.flatMap((v, i) => (i % 2 ? [] : shown(v, points[i + 1]))));

  /** Each mark with where it is on screen. */
  const placed = $derived(marks.map((m) => { const [x, y] = m.kind === 'draw' ? [0, 0] : shown(m.x, m.y); return { m, x, y }; }));
  // What is being set shows already, before it is added.
  const preview = (part: 'numbers' | 'watermark') => pdfs.tool === part && !file.choices.hidden[part];
  const numbers = $derived(preview('numbers') ? file.choices.numbers : file.state.numbers);
  const mark = $derived(preview('watermark') && file.choices.watermark.text.trim() ? file.choices.watermark : file.state.watermark);
  const number = $derived.by(() => {
    if (!numbers) return null;
    const text = numberText(numbers.format, numbers.start + at, numbers.start + file.state.pages.length - 1);
    const width = widthOf(text, numbers.size), [x, y] = numberPlace(numbers.position, size, width, numbers.size, numbers.margin);
    return { text, x, y, width };
  });
  /** Text width as the saved file will have it, near enough: the screen font is as wide as the PDF's. */
  const widthOf = (text: string, points: number) => {
    const measure = new OffscreenCanvas(1, 1).getContext('2d')!;
    measure.font = `${points}px Helvetica, Arial, sans-serif`;
    return measure.measureText(text).width;
  };
  const stamp = $derived(mark?.text ? watermarkSize(mark.size, widthOf(mark.text, mark.size), mark.angle, size) : 0);
  const go = (to: number) => (file.page = Math.max(0, Math.min(file.state.pages.length - 1, to)));
</script>

<svelte:window onkeydown={anyKeys} />
<!-- svelte-ignore a11y_no_static_element_interactions (Escape does the same by keyboard) -->
<div class="stage" bind:clientWidth={width} bind:clientHeight={height} onpointerdown={(e) => { if (e.target === e.currentTarget) file.picked = null; }}>
  <div class="sheet" style:width="{size[0] * scale}px" style:height="{size[1] * scale}px">
    <canvas {@attach paint} aria-hidden="true"></canvas>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <svg bind:this={svg} viewBox="0 0 {size[0]} {size[1]}" role="group" aria-label="Added to page {at + 1}" class={{ drawing: annotating || redacting }}
      onpointerdown={down} ondblclick={edit} onpointermove={move} onpointerup={up} onpointercancel={() => { sketch = []; drag = box = null; }}>
      {#each placed as { m, x, y } (m.id)}
        <g data-mark={m.id} role="button" class={{ picked: annotating && file.picked === m.id, editing: editing === m.id }} onfocus={() => { if (annotating) file.picked = m.id; }} tabindex={annotating ? 0 : -1} aria-label="{name(m)}. Arrows move it, Delete removes it." onkeydown={(e) => keys(e, m)}
          transform={drag?.id === m.id ? `translate(${drag.by[0]} ${drag.by[1]})` : undefined}>
          {#if m.kind === 'text'}
            <text {x} {y} font-size={m.size} fill={m.color} transform="rotate({turn - m.turn} {x} {y})">{#each m.text.split('\n') as line, i}<tspan {x} dy={i ? m.size * 1.2 : 0}>{line}</tspan>{/each}</text>
          {:else if m.kind === 'draw'}
            <path d={linePath(m.points)} stroke={m.color} stroke-width={m.width} />
          {:else}
            <image href={url(m.bytes)} x={x - m.w / 2} y={y - m.h / 2} width={m.w} height={m.h} preserveAspectRatio="none" transform="rotate({turn - m.turn} {x} {y})" />
          {/if}
        </g>
      {/each}
      {#each covers as c, i (c.id)}
        <rect class="cover" data-cover={c.id} x={c.x} y={c.y} width={c.w} height={c.h} role="button" tabindex={redacting ? 0 : -1} aria-label="Box {i + 1}. Arrows move it, Shift and arrows resize it, Delete removes it." onkeydown={(e) => coverKeys(e, c.id)} />
      {/each}
      {#if box}<rect class="cover" x={Math.min(box[0], box[2])} y={Math.min(box[1], box[3])} width={Math.abs(box[2] - box[0])} height={Math.abs(box[3] - box[1])} />{/if}
      {#if sketch.length}<path d={pathOf(sketch)} stroke={pdfs.pen.color} stroke-width={pdfs.pen.width} />{/if}
      {#if mark?.text}
        <text class="watermark" x={size[0] / 2} y={size[1] / 2} dy={stamp * 0.35} font-size={stamp} fill={mark.color} opacity={mark.opacity} transform="rotate({-mark.angle} {size[0] / 2} {size[1] / 2})">{mark.text}</text>
      {/if}
      {#if number}<text x={number.x} y={number.y} font-size={numbers!.size} textLength={number.width} lengthAdjust="spacingAndGlyphs">{number.text}</text>{/if}
    </svg>
    {#each placed as { m, x, y } (m.id)}
      {#if m.kind === 'text' && editing === m.id}
        {const lines = $derived(m.text.split('\n'))}
        <textarea aria-label="Edit the text" wrap="off" rows={lines.length} value={m.text} spellcheck="false" style:left="{x * scale}px" style:top="{(y - m.size * 0.95) * scale}px"
          style:font-size="{m.size * scale}px" style:color={m.color} style:width="{(Math.max(...lines.map((l) => widthOf(l, m.size))) + m.size * 2) * scale}px"
          style:transform="rotate({turn - m.turn}deg)" style:transform-origin="0 {m.size * 0.95 * scale}px" {@attach (node) => { node.focus(); node.select(); }}
          oninput={(e) => file.setMark(m.id, { text: e.currentTarget.value })} onblur={done} onkeydown={(e) => { if (e.key === 'Escape' || e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); done(); } }}></textarea>
      {/if}
    {/each}
  </div>
</div>
<div class="bar">
  <button onclick={() => go(at - 1)} disabled={at === 0} aria-label="Previous page">Previous</button>
  <label>Page <input type="number" min="1" max={file.state.pages.length} value={at + 1} onchange={(e) => { go(+e.currentTarget.value - 1); e.currentTarget.value = String(file.page + 1); }}></label>
  <span class="soft">of {file.state.pages.length}</span>
  <button onclick={() => go(at + 1)} disabled={at === file.state.pages.length - 1} aria-label="Next page">Next</button>
</div>

<style>
  .stage { flex: 1; min-height: 0; overflow: hidden; display: grid; place-items: center; }
  .sheet { position: relative; outline: 1px solid var(--line); background: #fff; }
  canvas, svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  svg { overflow: hidden; }
  svg text { font-family: Helvetica, Arial, sans-serif; white-space: pre; user-select: none; }
  svg path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .cover { fill: #000; opacity: 0.85; }
  rect:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .watermark { text-anchor: middle; pointer-events: none; }
  .drawing { cursor: crosshair; touch-action: none; }
  .drawing g { cursor: move; }
  g.picked, g:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  g.editing { visibility: hidden; }
  textarea { position: absolute; resize: none; overflow: hidden; padding: 0; border: 0; border-radius: 0; outline: 2px solid var(--accent); outline-offset: 3px; background: #fff; font-family: Helvetica, Arial, sans-serif; line-height: 1.2; white-space: pre; }
  .bar { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; padding: 6px 12px; border-top: 1px solid var(--line); background: var(--panel); }
  .bar input { width: 4.5em; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 4px 8px; }
</style>
