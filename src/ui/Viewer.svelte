<script lang="ts">
  import { untrack } from 'svelte';
  import { preview } from '../engine/pool';
  import type { HideBox, Stamp, TextItem } from '../lib/doc';
  import { fileSize, formatName } from '../lib/files';
  import { apply, invert, type Matrix } from '../lib/geometry';
  import { corners, fullMatrix, layout } from '../lib/layout';
  import { player } from './player.svelte';
  import { editor, type Item } from './store.svelte';
  import VideoPicture from './VideoPicture.svelte';

  let { item, active = $bindable() }: { item: Item; active: number } = $props();
  let width = $state(0), height = $state(0), canvas = $state<HTMLCanvasElement>();
  let zoom = $state<number | null>(null), pan = $state({ x: 0, y: 0 }), split = $state(50), error = $state('');

  const doc = $derived(editor.view(item)), made = $derived(item.current);
  const sizes = $derived(layout(doc, item.w, item.h)), size = $derived(sizes.out);
  const fit = $derived(Math.min(1 / devicePixelRatio, Math.max(0.001, (width - 32) / size.w), Math.max(0.001, (height - 32) / size.h)));
  const scale = $derived(zoom ?? fit);
  /** Keeps a video's cut-off edges out of the space around it. */
  const clip = $derived(`inset(${sizes.space.y * scale}px ${(size.w - sizes.space.x - sizes.inner.w) * scale}px ${(size.h - sizes.space.y - sizes.inner.h) * scale}px ${sizes.space.x * scale}px)`);
  const box = $derived({ w: size.w * scale, h: size.h * scale, x: (width - size.w * scale) / 2 + pan.x, y: (height - size.h * scale) / 2 + pan.y });
  const comparing = $derived(editor.tool === 'compress');
  const toImage = $derived(fullMatrix(doc, item.w, item.h));

  $effect(() => { void item.id; untrack(() => { zoom = null; pan = { x: 0, y: 0 }; }); });
  $effect(() => {
    if (item.video) return;
    void item.made; // drawn again once it is upscaled
    preview({
      from: item, doc, maxSide: comparing || editor.tool === 'upscale' ? 8192 : 1600, // comparing needs the real pixels
      show: (b) => {
        error = '';
        if (!canvas) return b.close();
        canvas.width = b.width; canvas.height = b.height;
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(b);
      },
      fail: (m) => { error = m; },
    });
  });

  function zoomTo(next: number | null, cx = width / 2, cy = height / 2) {
    if (next === null) { zoom = null; pan = { x: 0, y: 0 }; return; }
    next = Math.min(32, Math.max(Math.min(fit, 0.02), next));
    const k = next / scale, x = cx - width / 2, y = cy - height / 2;
    pan = { x: x - (x - pan.x) * k, y: y - (y - pan.y) * k };
    zoom = next;
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomTo(scale * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    else pan = { x: pan.x - e.deltaX, y: pan.y - e.deltaY };
  }
  /** Listens to wheel events in a way that can stop the page from scrolling. */
  const onwheel = (node: HTMLElement) => { node.addEventListener('wheel', wheel, { passive: false }); };

  // One drag at a time. Two fingers pinch.
  const fingers = new Map<number, { x: number; y: number }>();
  let drag: ((x: number, y: number) => void) | null = null;
  function begin(e: PointerEvent, move: (x: number, y: number) => void) {
    if (e.button) return;
    e.stopPropagation();
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = move;
  }
  let stage: HTMLElement;
  function moved(e: PointerEvent) {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    if (fingers.size === 2) {
      const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)![1], r = stage.getBoundingClientRect();
      const k = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
      zoomTo(scale * k, (now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top);
    } else drag?.(e.clientX, e.clientY);
    fingers.set(e.pointerId, now);
  }
  const ended = (e: PointerEvent) => { fingers.delete(e.pointerId); if (!fingers.size) drag = null; };
  const onImage = (x: number, y: number) => {
    const r = stage.getBoundingClientRect();
    return { x: (x - r.left - box.x) / scale, y: (y - r.top - box.y) / scale };
  };
  const onSource = (x: number, y: number) => { const p = onImage(x, y); return apply(invert(toImage), p.x, p.y); };

  function startPan(e: PointerEvent) {
    const from = { x: e.clientX, y: e.clientY }, start = pan;
    begin(e, (x, y) => { pan = { x: start.x + x - from.x, y: start.y + y - from.y }; });
  }
  function press(e: PointerEvent) {
    if (editor.tool !== 'hide') return startPan(e);
    const a = onSource(e.clientX, e.clientY), id = Date.now(), last = doc.hide.at(-1);
    const look = last ? { style: last.style, color: last.color, strength: last.strength } : { style: 'solid' as const, color: '#000000', strength: 50 };
    begin(e, (x, y) => {
      const b = onSource(x, y);
      const next: HideBox = { id, ...look, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
      if (next.w * scale < 3 && next.h * scale < 3) return;
      active = id;
      editor.edit(`hide-${id}`, (d) => ({ ...d, hide: [...d.hide.filter((h) => h.id !== id), next] }));
    });
  }
  const editBox = (b: HideBox, change: Partial<HideBox>) => editor.edit(`hide-${b.id}`, (d) => ({ ...d, hide: d.hide.map((h) => (h.id === b.id ? { ...h, ...change } : h)) }));
  function moveBox(e: PointerEvent, b: HideBox) {
    active = b.id;
    const a = onSource(e.clientX, e.clientY);
    begin(e, (x, y) => { const p = onSource(x, y); editBox(b, { x: b.x + p.x - a.x, y: b.y + p.y - a.y }); });
  }
  function sizeBox(e: PointerEvent, b: HideBox, corner: number) {
    const ax = corner === 0 || corner === 3 ? b.x + b.w : b.x, ay = corner < 2 ? b.y + b.h : b.y;
    begin(e, (x, y) => {
      const p = onSource(x, y);
      editBox(b, { x: Math.min(ax, p.x), y: Math.min(ay, p.y), w: Math.max(1, Math.abs(p.x - ax)), h: Math.max(1, Math.abs(p.y - ay)) });
    });
  }
  function moveText(e: PointerEvent, t: TextItem) {
    active = t.id;
    const a = onImage(e.clientX, e.clientY);
    begin(e, (x, y) => {
      const p = onImage(x, y), at = (v: number) => Math.min(1, Math.max(0, Math.abs(v - 0.5) < 0.012 ? 0.5 : v)); // snaps to the middle
      editor.edit(`text-${t.id}`, (d) => ({ ...d, text: d.text.map((o) => (o.id === t.id ? { ...o, x: at(t.x + (p.x - a.x) / size.w), y: at(t.y + (p.y - a.y) / size.h) } : o)) }));
    });
  }
  function moveStamp(e: PointerEvent, s: Stamp) {
    active = s.id;
    const a = onImage(e.clientX, e.clientY);
    begin(e, (x, y) => {
      const p = onImage(x, y), at = (v: number) => Math.min(1, Math.max(0, v));
      editor.edit(`stamp-${s.id}`, (d) => ({ ...d, stamps: d.stamps.map((o) => (o.id === s.id ? { ...o, x: at(s.x + (p.x - a.x) / size.w), y: at(s.y + (p.y - a.y) / size.h) } : o)) }));
    });
  }
  function moveSplit(e: PointerEvent) {
    begin(e, (x) => { split = Math.min(100, Math.max(0, (onImage(x, 0).x / size.w) * 100)); });
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['stage', { draw: editor.tool === 'hide' }]} bind:this={stage} bind:clientWidth={width} bind:clientHeight={height}
  {@attach onwheel} onpointerdown={press} onpointermove={moved} onpointerup={ended} onpointercancel={ended}>
  <div class={['image', { pixels: scale * devicePixelRatio >= 3 }]} style:left="{box.x}px" style:top="{box.y}px" style:width="{box.w}px" style:height="{box.h}px">
    {#if item.video}<div class="moving" style:background={doc.resize.fill ?? '#000'}><div class="moving" style:clip-path={clip}><VideoPicture {item} m={toImage.map((v) => v * scale) as Matrix} /></div></div>
    {:else}<canvas bind:this={canvas} aria-label="Preview of {item.name}"></canvas>{/if}
    {#if comparing && made && item.output}
      <div class="after" style:clip-path="inset(0 0 0 {split}%)">{#if item.video && made.to !== 'gif'}<!-- svelte-ignore a11y_media_has_caption --><video src={made.url} aria-label="Compressed result" muted playsinline preload="auto" {@attach (el) => player.showAfter(el as HTMLVideoElement)}></video>
        {:else}<img src={made.url} alt="Compressed result" draggable="false">{/if}</div>
      <div class="split" style:left="{split}%" onpointerdown={moveSplit}><i></i></div>
    {/if}
    {#if editor.tool === 'hide'}
      <svg viewBox="0 0 {size.w} {size.h}">
        {#each doc.hide as b (b.id)}
                    <polygon points={corners(toImage, b).map((p) => `${p.x},${p.y}`).join(' ')} class={{ active: active === b.id }} onpointerdown={(e) => moveBox(e, b)} />
          {#if active === b.id}
            {#each corners(toImage, b) as p, i}<circle cx={p.x} cy={p.y} r={7 / scale} onpointerdown={(e) => sizeBox(e, b, i)} />{/each}
          {/if}
        {/each}
      </svg>
    {:else if editor.tool === 'split'}
      {#each { length: editor.pieces.columns - 1 } as _, i}<i class="cut" style:left="{((i + 1) / editor.pieces.columns) * 100}%"></i>{/each}
      {#each { length: editor.pieces.rows - 1 } as _, i}<i class="cut across" style:top="{((i + 1) / editor.pieces.rows) * 100}%"></i>{/each}
    {:else if editor.tool === 'picture'}
      {#each doc.stamps as s (s.id)}
        {#if !s.repeat}
          <div class={['text', { active: active === s.id }]} onpointerdown={(e) => moveStamp(e, s)} style:left="{s.x * 100}%" style:top="{s.y * 100}%"
            style:width="{s.size}%" style:aspect-ratio="{s.picture.width} / {s.picture.height}" style:transform="translate(-50%, -50%) rotate({s.angle}deg)"></div>
        {/if}
      {/each}
    {:else if editor.tool === 'text'}
      {#each doc.text as t (t.id)}
        {#if !t.repeat}
          <div class={['text', { active: active === t.id }]} onpointerdown={(e) => moveText(e, t)}
            style:left="{t.x * 100}%" style:top="{t.y * 100}%" style:font-family={t.font} style:font-weight={t.bold ? 700 : 400}
            style:font-size="{(t.size / 100) * Math.min(size.w, size.h) * scale}px" style:transform="translate(-50%, -50%) rotate({t.angle}deg)">{t.text || ' '}</div>
        {/if}
      {/each}
    {/if}
  </div>
  {#if comparing && made && item.output}
    <p class="tag left">Before{#if item.size}, {formatName[item.format]} {fileSize(item.size)}{/if}</p>
    <p class="tag right">After, {formatName[made.to]} {fileSize(made.data.blob.size)}</p>
  {/if}
  {#if error}<p class="tag left" role="alert">{error}</p>{/if}
</div>
<div class="bar">
  {#if comparing && made && item.output}
    <label>Compare <input type="range" min="0" max="100" bind:value={split} aria-label="Before and after position"></label>
  {:else}<span></span>{/if}
  <span class="zoom">
    <button onclick={() => zoomTo(scale / 1.5)} aria-label="Zoom out">−</button>
    <output>{Math.round(scale * devicePixelRatio * 100)}%</output>
    <button onclick={() => zoomTo(scale * 1.5)} aria-label="Zoom in">+</button>
    <button onclick={() => zoomTo(null)} aria-pressed={zoom === null}>Fit</button>
    <button onclick={() => zoomTo(1 / devicePixelRatio)}>Actual size</button>
  </span>
</div>

<style>
  .stage { position: relative; overflow: hidden; flex: 1; min-height: 0; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
  .stage:active { cursor: grabbing; }
  .stage.draw { cursor: crosshair; }
  .image { position: absolute; background: var(--checks); }
  .image canvas, .after, .after img, .after video, .moving, svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .moving { overflow: hidden; background: #000; } .after video { object-fit: fill; }
  .after { background: var(--checks); }
  .pixels canvas, .pixels img { image-rendering: pixelated; }
  svg { overflow: visible; }
  .split { position: absolute; top: 0; bottom: 0; width: 32px; margin-left: -16px; cursor: ew-resize; }
  .split::before { content: ''; position: absolute; inset: 0 15px; background: #fff; box-shadow: 0 0 0 1px #0006; }
  .split i { position: absolute; top: 50%; left: 7px; width: 18px; height: 36px; margin-top: -18px; background: #fff; box-shadow: 0 0 0 1px #0006; }
  .tag { position: absolute; bottom: 0; margin: 0; padding: 4px 10px; background: var(--panel); font-size: 12px; pointer-events: none; }
  .left { left: 0; } .right { right: 0; }
  polygon { fill: transparent; stroke: #fff; stroke-width: 1.5; vector-effect: non-scaling-stroke; stroke-dasharray: 4 3; cursor: move; filter: drop-shadow(0 0 1px #000); }
  polygon.active { stroke: var(--accent); stroke-dasharray: none; stroke-width: 2; }
  circle { fill: #fff; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; cursor: nwse-resize; }
  .cut { position: absolute; top: 0; bottom: 0; width: 1px; background: #fff; box-shadow: 0 0 0 1px #0007; pointer-events: none; }
  .cut.across { top: auto; bottom: auto; left: 0; right: 0; width: auto; height: 1px; }
  .text { position: absolute; white-space: pre; text-align: center; line-height: 1.2; color: transparent; outline: 1px dashed #fff; box-shadow: 0 0 0 1px #0008; cursor: move; min-width: 1em; }
  .text.active { outline: 2px solid var(--accent); }
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; }
  .bar label { display: flex; align-items: center; gap: 8px; min-width: 0; } .bar input { accent-color: var(--accent); min-width: 0; }
  .zoom { display: flex; align-items: center; gap: 2px; } .zoom button { border-color: transparent; background: none; padding: 4px 8px; white-space: nowrap; }
  output { min-width: 3.2em; text-align: center; font-variant-numeric: tabular-nums; }
  @media (max-width: 800px) { output, .bar label { font-size: 12px; } .bar input { width: 90px; } }
</style>
