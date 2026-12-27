<script lang="ts">
  import { textBlock } from '../engine/render';
  import { showsAt, type Doc, type HideBox, type Mark, type Stamp, type TextItem } from '../lib/doc';
  import { apply, invert, type Matrix } from '../lib/geometry';
  import { corners } from '../lib/layout';
  import { hasCorners, markPath, setCorner } from '../lib/marks';
  import { changeObject, copyObject, findObject, moveObject, nameObject, removeObject, resized, shifted, snapMiddle, turned, type Kind, type Thing } from '../lib/objects';
  import { outline, reshape } from '../lib/outline';
  import { arrows, elsewhere, usesArrows } from './keys';
  import { editor, type Item } from './store.svelte';

  /**
   * The things on the picture that can be selected, moved, resized and typed in: texts, pictures on top, drawn marks
   * and covered areas. They work as in other editors, from whatever tool is open. `kinds` are those that react now.
   */
  interface Props {
    item: Item; doc: Doc; toImage: Matrix; size: { w: number; h: number }; scale: number; active: number; kinds: Kind[];
    /** Follows the pointer until it is let go. */
    drag: (e: PointerEvent, move: (x: number, y: number) => void, done?: () => void) => void;
    /** From the screen to pixels of the finished image. */
    onImage: (x: number, y: number) => { x: number; y: number };
  }
  let { item, doc, toImage, size, scale, active = $bindable(), kinds, drag, onImage }: Props = $props();

  const frame = $derived({ out: size, toImage });
  const own = $derived(kinds.find((k) => k === editor.tool));
  /** In its own tool everything is shown. Elsewhere only what is in the picture at this moment of a video. */
  const here = <T extends Thing>(kind: Kind, list: T[]) => (!kinds.includes(kind) ? [] : list.filter((t) => !('repeat' in t && t.repeat) && (kind === editor.tool || showsAt(t, item.video ? item.time : null))));
  const hides = $derived(here('hide', doc.hide)), marks = $derived(here('draw', doc.marks)), stamps = $derived(here('picture', doc.stamps)), texts = $derived(here('text', doc.text));
  const chosen = $derived(own && findObject(doc, own, active));

  /** Where the middle of a text or picture is being held, to show the line it has snapped to. */
  let guide = $state({ x: false, y: false });
  let typing = $state<number | null>(null);
  const ruler = new OffscreenCanvas(1, 1).getContext('2d')!;
  /** The box a text or picture takes on screen. */
  function area(kind: 'text' | 'picture', t: TextItem | Stamp) {
    if (kind === 'picture') { const s = t as Stamp, w = (s.size / 100) * size.w * scale; return { w, h: (w * s.picture.height) / s.picture.width }; }
    const b = textBlock(ruler, t as TextItem, Math.min(size.w, size.h));
    return { w: Math.max(b.w, b.size) * scale, h: b.h * scale };
  }
  const at = (x: number, y: number) => { const p = apply(toImage, x, y); return { x: p.x * scale, y: p.y * scale }; };

  function open(kind: Kind, id: number) {
    editor.tool = kind;
    if (kind === 'draw') editor.drawing = 'select';
    active = id;
  }
  const remove = (kind: Kind, id: number) => editor.edit(`${kind}-${id}-remove`, (d) => removeObject(d, kind, id));
  function copy(kind: Kind, id: number, label: string, far: number) {
    const next = Date.now();
    editor.edit(label, (d) => copyObject(d, kind, id, next, far / scale, far / scale, frame));
    return next;
  }

  let last = { id: 0, at: 0, x: 0, y: 0 };
  /** A press selects, a drag moves, and with Alt the drag takes a copy with it. A second press on a text types in it. */
  function pick(e: PointerEvent, kind: Kind, id: number) {
    if (e.button) return;
    const again = last.id === id && e.timeStamp - last.at < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < (e.pointerType === 'touch' ? 24 : 6);
    last = { id, at: e.timeStamp, x: e.clientX, y: e.clientY };
    open(kind, id);
    if (again && kind === 'text') { e.preventDefault(); e.stopPropagation(); typing = id; return; }
    const from = { x: e.clientX, y: e.clientY }, start = findObject(doc, kind, id)!, a = onImage(from.x, from.y), copied = e.altKey;
    let moving = 0, label = `${kind}-${id}-move-${Date.now()}`;
    drag(e, (x, y) => {
      if (!moving) {
        if (Math.hypot(x - from.x, y - from.y) < 3) return; // a click only selects
        moving = id;
        if (copied) { label = `${kind}-${id}-copy-${Date.now()}`; active = moving = copy(kind, id, label, 0); }
      }
      const p = onImage(x, y);
      let next = shifted(start, kind, p.x - a.x, p.y - a.y, frame);
      if (kind === 'text' || kind === 'picture') {
        const s = start as TextItem | Stamp, sx = snapMiddle(s.x + (p.x - a.x) / size.w), sy = snapMiddle(s.y + (p.y - a.y) / size.h);
        guide = { x: sx.snapped, y: sy.snapped };
        next = { ...s, x: sx.v, y: sy.v };
      }
      editor.edit(label, (d) => changeObject(d, kind, id === moving ? id : moving, () => ({ ...next, id: moving })));
    }, () => { guide = { x: false, y: false }; });
  }

  type Sized = TextItem | Stamp;
  const limits = (kind: Kind) => (kind === 'text' ? [1, 50] : [1, 100]);
  const change = (kind: Kind, id: number, label: string, next: Partial<Sized>) => editor.edit(`${kind}-${id}-${label}`, (d) => changeObject(d, kind, id, (t) => ({ ...t, ...next })));
  function handle(e: PointerEvent, kind: 'text' | 'picture', t: Sized, what: 'size' | 'turn') {
    if (e.button) return;
    const middle: [number, number] = [t.x * size.w, t.y * size.h], p = onImage(e.clientX, e.clientY), from: [number, number] = [p.x, p.y], label = `${what}-${Date.now()}`;
    let shift = e.shiftKey;
    const keys = (k: KeyboardEvent) => { shift = k.shiftKey; };
    addEventListener('keydown', keys); addEventListener('keyup', keys);
    drag(e, (x, y) => {
      const q = onImage(x, y), to: [number, number] = [q.x, q.y];
      change(kind, t.id, label, what === 'size' ? { size: resized(t.size, middle, from, to, limits(kind)[0], limits(kind)[1]) } : { angle: turned(middle, to, shift) });
    }, () => { removeEventListener('keydown', keys); removeEventListener('keyup', keys); });
  }
  function handleKeys(e: KeyboardEvent, kind: 'text' | 'picture', t: Sized, what: 'size' | 'turn') {
    const d = arrows[e.key];
    if (!d) return;
    e.preventDefault();
    const way = d[0] - d[1], [min, max] = limits(kind);
    change(kind, t.id, what, what === 'size' ? { size: Math.min(max, Math.max(min, t.size + way * (e.shiftKey ? 5 : 1))) } : { angle: turned([0, 0], [Math.sin(((t.angle + way * (e.shiftKey ? 15 : 1)) * Math.PI) / 180), -Math.cos(((t.angle + way * (e.shiftKey ? 15 : 1)) * Math.PI) / 180)]) });
  }

  /** Moves one end of a line or one corner of a box, a drawn one or a covered one, to a point in the original's pixels. */
  function reshaped(t: Mark | HideBox, i: number, x: number, y: number): Thing {
    if (own === 'draw') return setCorner(t as Mark, i, x, y);
    const b = t as HideBox, ax = i === 0 || i === 3 ? b.x + b.w : b.x, ay = i < 2 ? b.y + b.h : b.y;
    return reshape(b, { x: Math.min(ax, x), y: Math.min(ay, y), w: Math.max(1, Math.abs(x - ax)), h: Math.max(1, Math.abs(y - ay)) });
  }
  const points = (t: Thing): [number, number][] => {
    if (own === 'draw') return hasCorners(t as Mark) ? (t as Mark).points : [];
    const b = t as HideBox;
    return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  };
  function corner(e: PointerEvent, t: Mark | HideBox, i: number) {
    if (e.button) return;
    const kind = own!, back = invert(toImage), label = `${kind}-${t.id}-corner-${Date.now()}`;
    drag(e, (x, y) => { const p = onImage(x, y), q = apply(back, p.x, p.y), next = reshaped(t, i, q.x, q.y); editor.edit(label, (d) => changeObject(d, kind, t.id, () => next)); });
  }
  function cornerKeys(e: KeyboardEvent, t: Mark | HideBox, i: number) {
    const d = arrows[e.key], kind = own!;
    if (!d) return;
    e.preventDefault();
    const far = (e.shiftKey ? 10 : 1) / scale, p = apply(toImage, ...points(t)[i]), q = apply(invert(toImage), p.x + d[0] * far, p.y + d[1] * far), next = reshaped(t, i, q.x, q.y);
    editor.edit(`${kind}-${t.id}-corner-${i}`, (d) => changeObject(d, kind, t.id, () => next));
  }

  /** Keys for what is selected. On the document, so they are taken before the timeline sees them. */
  function keys(e: KeyboardEvent) {
    if (!chosen || !own || editor.picking || elsewhere(e)) return;
    const mod = e.metaKey || e.ctrlKey, d = arrows[e.key];
    if (e.key === 'Escape') { active = 0; (document.activeElement as HTMLElement | null)?.blur(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { remove(own, chosen.id); active = 0; }
    else if (mod && e.key.toLowerCase() === 'd') active = copy(own, chosen.id, `${own}-copy-${Date.now()}`, 16);
    else if (d && !mod && !e.altKey && !usesArrows(e)) {
      const far = (e.shiftKey ? 10 : 1) / scale, id = chosen.id, kind = own;
      editor.edit(`${kind}-${id}-nudge`, (doc) => moveObject(doc, kind, id, d[0] * far, d[1] * far, frame));
    } else return;
    e.preventDefault();
  }
  function itemKeys(e: KeyboardEvent, kind: Kind, id: number) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation(); // Space would play the video
    if (kind === 'text' && kind === own && e.key === 'Enter') { active = id; typing = id; } else open(kind, id);
  }
  const focus = (kind: Kind, id: number) => { if (kind === editor.tool) active = id; };

  function typed() {
    const t = doc.text.find((t) => t.id === typing);
    typing = null;
    if (t && !t.text.trim()) { remove('text', t.id); active = 0; }
  }
  const begin = (el: HTMLTextAreaElement) => { el.focus(); el.select(); };
  $effect(() => { if (own !== 'text') typing = null; });
</script>

<svelte:document onkeydown={keys} />

{#if hides.length || marks.length}
  <svg viewBox="0 0 {size.w} {size.h}">
    {#each hides as b (b.id)}
      <polygon points={outline(b).map(([x, y]) => apply(toImage, x, y)).map((p) => `${p.x},${p.y}`).join(' ')} class={{ own: own === 'hide', active: own === 'hide' && active === b.id }}
        tabindex="0" role="button" aria-label={nameObject(doc, 'hide', b.id)} onpointerdown={(e) => pick(e, 'hide', b.id)} onfocus={() => focus('hide', b.id)} onkeydown={(e) => itemKeys(e, 'hide', b.id)} />
    {/each}
    {#each marks as mark (mark.id)}
      {const p = $derived(markPath(mark, toImage, item.w, item.h))}
      <path class="hit" d={p.line + p.solid} stroke-width={Math.max(p.width, 16 / scale)} fill={p.solid ? 'transparent' : 'none'}
        tabindex="0" role="button" aria-label={nameObject(doc, 'draw', mark.id)} onpointerdown={(e) => pick(e, 'draw', mark.id)} onfocus={() => focus('draw', mark.id)} onkeydown={(e) => itemKeys(e, 'draw', mark.id)} />
      {#if own === 'draw' && active === mark.id}<path class="chosen" d={p.line + p.solid} />{/if}
    {/each}
  </svg>
{/if}

{#each [['picture', stamps], ['text', texts]] as const as [kind, list]}
  {#each list as t (t.id)}
    {const box = $derived(area(kind, t))}
    {const selected = $derived(own === kind && active === t.id)}
    <div class={['thing', { own: own === kind, selected }]} style:left="{t.x * 100}%" style:top="{t.y * 100}%" style:width="{box.w}px" style:height="{box.h}px" style:rotate="{t.angle}deg">
      <button class="body" aria-label={nameObject(doc, kind, t.id)} aria-pressed={selected} onpointerdown={(e) => pick(e, kind, t.id)} onfocus={() => focus(kind, t.id)}
        onkeydown={(e) => itemKeys(e, kind, t.id)}></button>
      {#if selected && typing !== t.id}
        {#each ['nw', 'ne', 'se', 'sw'] as c}
          <button class={['handle', c]} aria-label="Resize. Arrow keys change the size." onpointerdown={(e) => handle(e, kind, t, 'size')} onkeydown={(e) => handleKeys(e, kind, t, 'size')}></button>
        {/each}
        <button class="handle turn" aria-label="Turn. Arrow keys turn it." title="Turn. Shift snaps to 15°" onpointerdown={(e) => handle(e, kind, t, 'turn')} onkeydown={(e) => handleKeys(e, kind, t, 'turn')}></button>
      {/if}
      {#if kind === 'text' && typing === t.id}
        {const s = $derived(t as TextItem)}
        {const px = $derived(textBlock(ruler, s, Math.min(size.w, size.h)).size * scale)}
        <!-- The letters stay those of the picture underneath. The field gives the caret and the selection. -->
        <textarea class={{ bent: s.curve }} aria-label="Type the text" spellcheck="false" wrap="off" value={s.text} {@attach begin}
          style:font-family={s.face ? `"${s.face.family}", sans-serif` : s.font} style:font-size="{px}px" style:font-weight={s.bold ? 700 : 400} style:font-style={s.italic ? 'italic' : 'normal'}
          style:line-height={(s.lineHeight ?? 120) / 100} style:letter-spacing="{(px * (s.spacing ?? 0)) / 100}px" style:text-align={s.align ?? 'center'} style:caret-color={s.color}
          oninput={(e) => change('text', s.id, 'text', { text: e.currentTarget.value } as Partial<TextItem>)} onblur={typed}
          onpointerdown={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}></textarea>
      {/if}
    </div>
  {/each}
{/each}

{#if chosen && (own === 'draw' || own === 'hide')}
  {#each points(chosen) as [x, y], i}
    {const p = $derived(at(x, y))}
    <button class="handle point" style:left="{p.x}px" style:top="{p.y}px" aria-label="{own === 'draw' && (chosen as Mark).points.length === 2 && ((chosen as Mark).kind === 'arrow' || (chosen as Mark).kind === 'line') ? 'End' : 'Corner'} {i + 1}. Arrow keys move it."
      onpointerdown={(e) => corner(e, chosen as Mark | HideBox, i)} onkeydown={(e) => cornerKeys(e, chosen as Mark | HideBox, i)}></button>
  {/each}
{/if}
{#if guide.x}<i class="guide"></i>{/if}
{#if guide.y}<i class="guide across"></i>{/if}

<style>
  svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; overflow: visible; pointer-events: none; }
  polygon, .hit { pointer-events: visiblePainted; cursor: move; outline: none; }
  polygon { pointer-events: all; fill: transparent; stroke: transparent; stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  polygon.own { stroke: #fff; stroke-dasharray: 4 3; filter: drop-shadow(0 0 1px #000); }
  polygon.active { stroke: var(--accent); stroke-dasharray: none; stroke-width: 2; }
  polygon:hover:not(.active), polygon:focus-visible { stroke: var(--accent); stroke-width: 2; }
  .hit { stroke: transparent; stroke-linecap: round; } .hit:focus-visible { stroke: #0b5fd066; }
  .chosen { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 5 4; vector-effect: non-scaling-stroke; pointer-events: none; }

  .thing { position: absolute; translate: -50% -50%; min-width: 14px; min-height: 14px; pointer-events: none; }
  button.body { position: absolute; inset: 0; width: 100%; min-height: 0; padding: 0; border: 0; border-radius: 0; background: none; cursor: move; pointer-events: auto; }
  .thing.own { outline: 1px dashed #fff; box-shadow: 0 0 0 1px #0008; }
  .thing:hover, .thing:has(.body:focus-visible) { outline: 2px solid var(--accent); }
  .thing.selected { outline: 2px solid var(--accent); box-shadow: none; z-index: 1; }

  button.handle { position: absolute; z-index: 2; width: 12px; height: 12px; min-height: 0; margin: -6px; padding: 0; border: 2px solid var(--accent); border-radius: 50%; background: #fff; pointer-events: auto; touch-action: none; }
  /* A larger area to hit than the dot itself. */
  .handle::after { content: ''; position: absolute; inset: -8px; }
  .nw, .ne { top: 0; } .sw, .se { top: 100%; } .nw, .sw { left: 0; } .ne, .se { left: 100%; }
  .nw, .se { cursor: nwse-resize; } .ne, .sw { cursor: nesw-resize; }
  .turn { left: 50%; top: -30px; cursor: grab; }
  .turn::before { content: ''; position: absolute; left: 3px; top: 10px; width: 2px; height: 18px; background: var(--accent); pointer-events: none; }
  .point { cursor: move; }
  @media (pointer: coarse) {
    button.handle { width: 16px; height: 16px; margin: -8px; } .handle::after { inset: -16px; }
    /* The corners reach outwards, so a small text can still be held in its middle. */
    .nw::after { inset: -28px -4px -4px -28px; } .ne::after { inset: -28px -28px -4px -4px; } .se::after { inset: -4px -28px -28px -4px; } .sw::after { inset: -4px -4px -28px -28px; }
    .turn { top: -46px; } .turn::before { left: 5px; top: 14px; height: 30px; }
  }

  textarea { position: absolute; left: 50%; top: 50%; translate: -50% -50%; width: calc(100% + 0.6em); height: 100%; box-sizing: content-box; margin: 0; padding: 0; border: 0; border-radius: 0; background: none; color: transparent; overflow: hidden; resize: none; white-space: pre; outline: none; pointer-events: auto; user-select: text; -webkit-user-select: text; }
  textarea.bent { background: var(--panel); color: var(--text); caret-color: var(--text) !important; }
  textarea::selection { background: #0b5fd066; }
  .guide { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; margin-left: -0.5px; background: #e0218a; pointer-events: none; }
  .guide.across { left: 0; right: 0; top: 50%; bottom: auto; width: auto; height: 1px; margin: -0.5px 0 0; }
</style>
