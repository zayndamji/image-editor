<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { angleTo, box, drawBackground, drawPiece, gapPixels, move, resizeTo, type Piece } from '../lib/collage';
  import type { Doc } from '../lib/doc';
  import { collage } from './collage-state.svelte';
  import { arrows, elsewhere } from './keys';
  import { editor, type Item } from './store.svelte';

  const used = $derived(editor.items.filter((i) => !collage.skip.includes(i.id)));
  $effect(() => { const ids = used.map((i) => i.id); untrack(() => collage.match(ids)); });

  // Small copies of the pictures with their edits, made again when the edits change.
  const small = new Map<string, { doc: Doc; bitmap: ImageBitmap | null }>();
  let ready = $state(0), note = $state(''), gone = false;
  async function fetch(item: Item, doc: Doc) {
    const entry = { doc, bitmap: small.get(item.id)?.bitmap ?? null };
    small.set(item.id, entry);
    try {
      // The maker is only loaded once a collage is arranged.
      const { smallPicture } = await import('../engine/collage');
      const bitmap = await smallPicture(item, doc, 800);
      if (gone || small.get(item.id) !== entry) return bitmap.close();
      entry.bitmap?.close();
      entry.bitmap = bitmap;
      ready++;
    } catch { note = `${item.name} could not be shown.`; }
  }
  $effect(() => {
    for (const i of used) { const doc = editor.view(i); if (small.get(i.id)?.doc !== doc) untrack(() => void fetch(i, doc)); }
    for (const [id, e] of small) if (!used.some((i) => i.id === id)) { e.bitmap?.close(); small.delete(id); }
  });
  onDestroy(() => { gone = true; for (const e of small.values()) e.bitmap?.close(); small.clear(); });

  const size = $derived(collage.size);
  const scale = $derived(Math.min(1, 1000 / Math.max(size.w, size.h)));
  const W = $derived(Math.round(size.w * scale)), H = $derived(Math.round(size.h * scale)), g = $derived(gapPixels(collage.gap, W, H));
  let canvas: HTMLCanvasElement;
  $effect(() => {
    void ready;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    drawBackground(ctx, W, H, collage.look);
    for (const p of collage.pieces) {
      const bitmap = small.get(p.id)?.bitmap;
      if (bitmap) drawPiece(ctx, p, { image: bitmap, width: bitmap.width, height: bitmap.height }, W, H, collage.look);
    }
  });
  const shown = $derived(ready && used.every((i) => small.get(i.id)?.bitmap));

  const places = $derived(collage.pieces.map((p) => ({ p, b: box(p, W, H, g) })));

  let drag: { pointer: number; kind: 'move' | 'size' | 'turn'; from: Piece; x: number; y: number } | null = null, frame: HTMLDivElement, gesture = 0; // a mouse keeps one pointer id, so drags are counted
  function down(e: PointerEvent, p: Piece, kind: 'move' | 'size' | 'turn') {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    collage.chosen = p.id;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    gesture++;
    drag = { pointer: e.pointerId, kind, from: p, x: e.clientX, y: e.clientY };
  }
  function moved(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { from, kind } = drag, r = frame.getBoundingClientRect(), k = W / r.width;
    if (kind === 'move' && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 2) return;
    collage.remember(`drag-${gesture}`);
    if (kind === 'move') return collage.set(move(from, (e.clientX - drag.x) * k, (e.clientY - drag.y) * k, W, H, g));
    const b = box(from, W, H, g), dx = (e.clientX - r.left) * k - b.x, dy = (e.clientY - r.top) * k - b.y;
    collage.set(kind === 'size' ? resizeTo(from, dx, dy, W, H, g) : { ...from, angle: e.shiftKey ? Math.round(angleTo(dx, dy) / 15) * 15 : angleTo(dx, dy) });
  }
  const up = () => { drag = null; };
  function keys(e: KeyboardEvent, p: Piece) {
    const step = e.shiftKey ? 0.05 : 0.01, d = arrows[e.key];
    if (!d) return;
    e.preventDefault();
    collage.change('key', move(p, d[0] * step * (W - g), d[1] * step * (H - g), W, H, g));
  }
  /** Delete and Escape for the picture that is selected, and undo, which here is about the arrangement. */
  function shortcuts(e: KeyboardEvent) {
    if (elsewhere(e)) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && collage.past.length) collage.undo();
    else if (!collage.chosen) return;
    else if (e.key === 'Delete' || e.key === 'Backspace') collage.leave(collage.chosen);
    else if (e.key === 'Escape') { collage.chosen = null; (document.activeElement as HTMLElement | null)?.blur(); }
    else return;
    e.preventDefault();
    e.stopPropagation(); // before the page's own undo sees it
  }
  const name = (id: string) => editor.items.find((i) => i.id === id)?.name ?? '';
</script>

<svelte:document onkeydown={shortcuts} />

<div class="stage" role="presentation" onpointerdown={() => (collage.chosen = null)}>
  <div class="frame" bind:this={frame} style:aspect-ratio="{W} / {H}" style:width="min(100cqw, {(100 * W) / H}cqh)" data-ready={!!shown}>
    <canvas bind:this={canvas} aria-label="Collage preview"></canvas>
    {#each places as { p, b } (p.id)}
      <div class={['piece', { chosen: collage.chosen === p.id }]} style:left="{((b.x - b.w / 2) / W) * 100}%" style:top="{((b.y - b.h / 2) / H) * 100}%" style:width="{(b.w / W) * 100}%" style:height="{(b.h / H) * 100}%" style:rotate="{p.angle}deg">
        <button class="body" aria-label="Move {name(p.id)}" aria-pressed={collage.chosen === p.id} onpointerdown={(e) => down(e, p, 'move')} onpointermove={moved} onpointerup={up} onpointercancel={up} onkeydown={(e) => keys(e, p)} onfocus={() => (collage.chosen = p.id)}></button>
        {#if collage.chosen === p.id}
          <span class="handle turn" role="presentation" title="Turn" onpointerdown={(e) => down(e, p, 'turn')} onpointermove={moved} onpointerup={up} onpointercancel={up}></span>
          <span class="handle size" role="presentation" title="Resize" onpointerdown={(e) => down(e, p, 'size')} onpointermove={moved} onpointerup={up} onpointercancel={up}></span>
        {/if}
      </div>
    {/each}
  </div>
  {#if note}<p role="alert">{note}</p>{/if}
</div>

<style>
  .stage { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; container-type: size; margin: 28px; }
  .frame { position: relative; background: var(--checks); touch-action: none; }
  canvas { display: block; width: 100%; height: 100%; }
  .piece { position: absolute; pointer-events: none; }
  .piece .body { position: absolute; inset: 0; width: 100%; border: 0; border-radius: 0; background: none; padding: 0; min-height: 0; cursor: move; pointer-events: auto; touch-action: none; }
  .chosen { outline: 2px solid var(--accent); z-index: 1; }
  .handle { position: absolute; width: 20px; height: 20px; border-radius: 50%; background: var(--panel); border: 2px solid var(--accent); pointer-events: auto; touch-action: none; }
  /* A larger area to hit with a finger than the dot itself. */
  .handle::after { content: ''; position: absolute; inset: -10px; }
  @media (pointer: coarse) { .handle::after { inset: -12px; } }
  .size { right: -10px; bottom: -10px; cursor: nwse-resize; }
  .turn { left: calc(50% - 10px); top: -34px; cursor: grab; }
  .turn::before { content: ''; position: absolute; left: 7px; top: 18px; width: 2px; height: 14px; background: var(--accent); }
</style>
