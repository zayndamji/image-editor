<script lang="ts">
  import { effectiveCrop, limitCrop, matrix, orientedSize, roundCrop, type Matrix, type Rect } from '../lib/geometry';
  import { preview } from '../engine/pool';
  import { editsSource } from '../engine/source-edits';
  import { defaultDoc, type Doc } from '../lib/doc';
  import { editor, type Item } from './store.svelte';
  import { cropAll } from './crop';
  import VideoPicture from './VideoPicture.svelte';
  import { elsewhere } from './keys';

  let { item, ratio }: { item: Item; ratio: number | null } = $props();
  let width = $state(0), height = $state(0), canvas = $state<HTMLCanvasElement>(), bitmap = $state.raw<ImageBitmap | null>(null);
  const shape = $derived(editor.view(item).shape), full = $derived(orientedSize(item.w, item.h, shape.turns));
  const crop = $derived(effectiveCrop(shape, item.w, item.h));
  const scale = $derived.by(() => {
    const t = Math.abs((shape.angle * Math.PI) / 180), c = Math.cos(t), s = Math.sin(t);
    return Math.max(0.001, Math.min((width - 48) / (full.w * c + full.h * s), (height - 48) / (full.w * s + full.h * c), 4));
  });
  const left = $derived(width / 2 - (full.w / 2) * scale), top = $derived(height / 2 - (full.h / 2) * scale);

  /** Pixels of the source to pixels on screen, with nothing cropped. */
  const toScreen = $derived.by((): Matrix => {
    const m = matrix({ ...shape, crop: { x: 0, y: 0, ...full } }, item.w, item.h);
    return [m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, m[4] * scale + left, m[5] * scale + top];
  });

  /** What has been worked into the source itself, which the picture to crop has to show too. */
  const worked = $derived.by(() => { const { perspective, distort, retouch } = editor.view(item); return JSON.stringify({ perspective, distort, retouch }); });
  $effect(() => {
    if (item.video) return;
    let live = true;
    const show = (b: ImageBitmap) => { if (live) { bitmap?.close(); bitmap = b; } else b.close(); };
    const doc: Doc = { ...defaultDoc, ...(JSON.parse(worked) as Partial<Doc>) };
    if (editsSource(doc)) preview({ from: item, doc, maxSide: 1600, show, fail: () => {} });
    else createImageBitmap(item.source).then(show);
    return () => { live = false; };
  });
  $effect(() => () => { bitmap?.close(); });
  $effect(() => {
    if (!bitmap || !canvas || !width || !height) return;
    const d = devicePixelRatio, ctx = canvas.getContext('2d')!;
    canvas.width = width * d; canvas.height = height * d;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(...(toScreen.map((v) => v * d) as Matrix));
    ctx.drawImage(bitmap, 0, 0, item.w, item.h);
  });

  let start: { x: number; y: number; crop: Rect; handle: string } | null = null;
  function press(e: PointerEvent) {
    const handle = (e.target as HTMLElement).dataset.handle;
    if (!handle || e.button) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    start = { x: e.clientX, y: e.clientY, crop, handle };
  }
  function move(e: PointerEvent) {
    if (!start) return;
    const keep = ratio ?? (e.shiftKey ? start.crop.w / start.crop.h : null); // Shift keeps the shape it had
    put(change(start.crop, start.handle, (e.clientX - start.x) / scale, (e.clientY - start.y) / scale, keep), start.crop, start.handle !== 'move' && keep !== null);
  }
  function put(next: Rect, from: Rect, together: boolean) {
    const limited = limitCrop(from, next, full.w, full.h, shape.angle, !together);
    cropAll(item, limited, ratio);
  }
  function change(r: Rect, handle: string, dx: number, dy: number, ratio: number | null): Rect {
    if (handle === 'move') return { ...r, x: r.x + dx, y: r.y + dy };
    const least = Math.min(r.w, r.h, Math.max(1, 12 / scale));
    let { x, y, w, h } = r;
    if (handle.includes('w')) w = Math.max(least, r.w - dx); else if (handle.includes('e')) w = Math.max(least, r.w + dx);
    if (handle.includes('n')) h = Math.max(least, r.h - dy); else if (handle.includes('s')) h = Math.max(least, r.h + dy);
    if (ratio) {
      if (handle.length === 2) { if (w / r.w > h / r.h) h = w / ratio; else w = h * ratio; }
      else if (handle === 'n' || handle === 's') w = h * ratio; else h = w / ratio;
    }
    x = handle.includes('w') ? r.x + r.w - w : handle.includes('e') ? r.x : r.x + (r.w - w) / 2;
    y = handle.includes('n') ? r.y + r.h - h : handle.includes('s') ? r.y : r.y + (r.h - h) / 2;
    return { x, y, w, h };
  }
  function key(e: KeyboardEvent) {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const n = e.shiftKey ? 10 : 1;
    put({ ...crop, x: crop.x + d[0] * n, y: crop.y + d[1] * n }, crop, false);
  }
  const shown = $derived(roundCrop(crop, shape.angle !== 0));
  /** Enter keeps the crop and Escape cancels, as in other editors. A button or link keeps its own Enter. */
  function finish(e: KeyboardEvent) {
    if (!editor.draft || e.defaultPrevented || elsewhere(e)) return;
    if (e.key === 'Enter' && !(e.target as Element).closest('button, a, summary, input')) editor.apply();
    else if (e.key === 'Escape') editor.discard();
    else return;
    e.preventDefault();
  }
  function twice(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), x = e.clientX - r.left - left, y = e.clientY - r.top - top;
    if (x >= crop.x * scale && x <= (crop.x + crop.w) * scale && y >= crop.y * scale && y <= (crop.y + crop.h) * scale) editor.apply();
  }
</script>

<svelte:window onkeydown={finish} />
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="stage" bind:clientWidth={width} bind:clientHeight={height} onpointerdown={press} onpointermove={move} ondblclick={twice}
  onpointerup={() => (start = null)} onpointercancel={() => (start = null)}>
  {#if item.video}<VideoPicture {item} m={toScreen} />{:else}<canvas bind:this={canvas}></canvas>{/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class={['crop', { round: shape.circle }]} data-handle="move" tabindex="0" role="application" aria-label="Crop area, {shown.w} by {shown.h} pixels. Arrow keys move it." onkeydown={key}
    style:left="{left + crop.x * scale}px" style:top="{top + crop.y * scale}px" style:width="{crop.w * scale}px" style:height="{crop.h * scale}px">
    <i class="v"></i><i class="h"></i>
    {#each ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as h}<b class={h} data-handle={h}></b>{/each}
  </div>
</div>
<div class="bar"><span>{shown.w} × {shown.h} px</span><span class="soft">Drag the corners or edges. Drag inside to move.</span></div>

<style>
  .stage { position: relative; overflow: hidden; flex: 1; min-height: 0; touch-action: none; user-select: none; -webkit-user-select: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .crop { position: absolute; cursor: move; box-shadow: 0 0 0 9999px #000a; outline: 1px solid #fff; }
  .round { border-radius: 50%; }
  .crop:focus-visible { outline: 2px solid var(--accent); }
  i { position: absolute; pointer-events: none; border: 0 solid #fff6; }
  .v { inset: 0 33.33%; border-width: 0 1px; } .h { inset: 33.33% 0; border-width: 1px 0; }
  b { position: absolute; width: 28px; height: 28px; margin: -14px; }
  b::after { content: ''; position: absolute; inset: 8px; background: #fff; box-shadow: 0 0 0 1px #0008; }
  .n, .s { left: 50%; cursor: ns-resize; } .e, .w { top: 50%; cursor: ew-resize; }
  .n::after, .s::after { inset: 11px 4px; } .e::after, .w::after { inset: 4px 11px; }
  .nw, .se { cursor: nwse-resize; } .ne, .sw { cursor: nesw-resize; }
  .nw, .n, .ne { top: 0; } .sw, .s, .se { top: 100%; } .nw, .w, .sw { left: 0; } .ne, .e, .se { left: 100%; }
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; font-variant-numeric: tabular-nums; }
  @media (pointer: coarse) { b { width: 44px; height: 44px; margin: -22px; } b::after { inset: 16px; } .n::after, .s::after { inset: 19px 12px; } .e::after, .w::after { inset: 12px 19px; } }
  @media (max-width: 800px) { .bar .soft { display: none; } }
</style>
