<script lang="ts">
  import { apply, invert, type Matrix } from '../lib/geometry';

  /**
   * Shows the retouching brush over the picture: the stroke being painted, the ring under the pointer and where clone
   * copies from. It also paints with the keyboard. Painting with the pointer happens in the viewer, which zooms too.
   * Positions are in the original's pixels, and `m` turns those into the picture's.
   */
  interface Props {
    m: Matrix; size: { w: number; h: number }; scale: number; original: { w: number; h: number }; radius: number;
    painting: [number, number][] | null; source: [number, number] | null;
    onpaint: (at: [number, number]) => void; onsource: (at: [number, number]) => void;
  }
  let { m, size, scale, original, radius, painting, source, onpaint, onsource }: Props = $props();
  let pointer = $state.raw<[number, number] | null>(null);
  /** The outline is for the keyboard only, not for painting with a mouse or finger. */
  let keyed = $state(false);
  const k = $derived(Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])));
  const on = (p: [number, number]) => apply(m, p[0], p[1]);

  function follow(e: PointerEvent) {
    const r = (e.currentTarget as Element).getBoundingClientRect(), p = apply(invert(m), ((e.clientX - r.left) / r.width) * size.w, ((e.clientY - r.top) / r.height) * size.h);
    pointer = [p.x, p.y];
  }
  function keys(e: KeyboardEvent) {
    keyed = true;
    const at = pointer ?? [original.w / 2, original.h / 2];
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (d) {
      // Steps as they look on screen, whatever way the picture is turned.
      const back = invert(m), from = on(at), far = Math.max(radius * k * (e.shiftKey ? 2 : 0.5), (e.shiftKey ? 20 : 4) / scale);
      const p = apply(back, from.x + d[0] * far, from.y + d[1] * far);
      pointer = [Math.min(original.w, Math.max(0, p.x)), Math.min(original.h, Math.max(0, p.y))];
    } else if (e.key === ' ' || e.key === 'Enter') onpaint(at);
    else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) onsource(at);
    else return;
    e.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<svg viewBox="0 0 {size.w} {size.h}" class={{ keyed }} tabindex="0" onkeyup={() => (keyed = true)} onpointerdown={() => (keyed = false)} role="application" aria-label="Brush. Arrow keys move it, Space paints, S chooses where to copy from."
  onkeydown={keys} onpointermove={follow} onfocus={() => (pointer ??= [original.w / 2, original.h / 2])}>
  {#if painting}
    <polyline points={[...painting, painting.at(-1)!].map((p) => { const q = on(p); return `${q.x},${q.y}`; }).join(' ')} stroke-width={radius * 2 * k} />
  {/if}
  {#if pointer}{const p = $derived(on(pointer))}<circle cx={p.x} cy={p.y} r={radius * k} />{/if}
  {#if source}
    {const p = $derived(on(source))}
    <path d="M{p.x - 9 / scale} {p.y}h{18 / scale}M{p.x} {p.y - 9 / scale}v{18 / scale}" />
  {/if}
</svg>

<style>
  svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; }
  svg:focus { outline: none; } svg.keyed:focus { outline: 2px solid var(--accent); }
  polyline { fill: none; stroke: #fff6; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  circle, path { fill: none; stroke: #fff; stroke-width: 1.5; vector-effect: non-scaling-stroke; filter: drop-shadow(0 0 1px #000); pointer-events: none; }
</style>
