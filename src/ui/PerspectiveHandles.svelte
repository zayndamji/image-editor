<script lang="ts">
  import { apply, type Matrix } from '../lib/geometry';
  import type { Corners } from '../lib/warp';

  /** Four corners to drag, drawn over the picture. `m` turns the original's pixels into the picture's. */
  interface Props { corners: Corners; m: Matrix; size: { w: number; h: number }; scale: number; onpress: (e: PointerEvent, i: number) => void; onnudge: (i: number, dx: number, dy: number) => void }
  let { corners, m, size, scale, onpress, onnudge }: Props = $props();
  const at = $derived(corners.map(([x, y]) => apply(m, x, y)));
  const names = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
  function key(e: KeyboardEvent, i: number) {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const far = (e.shiftKey ? 20 : 4) / scale; // screen pixels
    onnudge(i, d[0] * far, d[1] * far);
  }
</script>

<svg viewBox="0 0 {size.w} {size.h}">
  <polygon points={at.map((p) => `${p.x},${p.y}`).join(' ')} />
  {#each at as p, i}
    <!-- A larger area to hit than the circle itself. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <circle class="reach" cx={p.x} cy={p.y} r={22 / scale} onpointerdown={(e) => onpress(e, i)} />
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
    <circle cx={p.x} cy={p.y} r={11 / scale} tabindex="0" role="button" aria-label="{names[i]} corner. Arrow keys move it." onpointerdown={(e) => onpress(e, i)} onkeydown={(e) => key(e, i)} />
  {/each}
</svg>

<style>
  svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  polygon { fill: none; stroke: #fff; stroke-width: 1.5; vector-effect: non-scaling-stroke; filter: drop-shadow(0 0 1px #000); pointer-events: none; }
  circle { fill: #ffffff40; stroke: #fff; stroke-width: 2; vector-effect: non-scaling-stroke; cursor: move; filter: drop-shadow(0 0 2px #000); }
  .reach { fill: transparent; stroke: none; filter: none; }
  circle:focus-visible { stroke: var(--accent); stroke-width: 4; outline: none; }
</style>
