<script lang="ts">
  import { straight, type Curve, type Curves } from '../lib/doc';
  import { curveTable, isStraight } from '../lib/effects';

  let { curves, onchange }: { curves: Curves; onchange: (change: Partial<Curves>) => void } = $props();
  const names: [keyof Curves, string][] = [['all', 'All'], ['red', 'Red'], ['green', 'Green'], ['blue', 'Blue']];
  let channel = $state<keyof Curves>('all'), box: SVGSVGElement, drag: number | null = null;
  const points = $derived(curves[channel]);
  const path = (c: Curve) => `M${Array.from(curveTable(c), (y, x) => `${x} ${255 - y}`).join('L')}`;
  const set = (c: Curve) => onchange({ [channel]: c });
  const near = (v: number, low: number, high: number) => Math.round(Math.min(high, Math.max(low, v)));

  /** Moves a point, but never past the ones next to it. */
  function put(i: number, x: number, y: number) {
    set(points.map((p, n) => (n === i ? [near(x, i ? points[i - 1][0] + 2 : 0, i < points.length - 1 ? points[i + 1][0] - 2 : 255), near(y, 0, 255)] : p)));
  }
  const place = (e: PointerEvent): [number, number] => { const r = box.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 255, (1 - (e.clientY - r.top) / r.height) * 255]; };
  function press(e: PointerEvent) {
    if (e.button) return;
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    const [x, y] = place(e), reach = e.pointerType === 'touch' ? 26 : 16, close = points.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < reach);
    if (close >= 0) drag = close;
    else {
      const at = points.findIndex((p) => p[0] > x), i = at < 0 ? points.length : at;
      if ((i && x - points[i - 1][0] < 2) || (i < points.length && points[i][0] - x < 2)) return;
      set([...points.slice(0, i), [near(x, 0, 255), near(y, 0, 255)], ...points.slice(i)]);
      drag = i;
    }
    const i = drag;
    requestAnimationFrame(() => box.querySelectorAll<SVGElement>('circle')[i]?.focus());
  }
  function remove(i: number) { if (points.length > 2) set(points.filter((_, n) => n !== i)); }
  function key(e: KeyboardEvent, i: number) {
    const [x, y] = points[i], n = e.shiftKey ? 10 : 1;
    const to = ({ ArrowLeft: [x - n, y], ArrowRight: [x + n, y], ArrowUp: [x, y + n], ArrowDown: [x, y - n] } as Record<string, number[]>)[e.key];
    if (to) put(i, to[0], to[1]);
    else if (e.key === 'Delete' || e.key === 'Backspace') remove(i);
    else return;
    e.preventDefault();
  }
</script>

<fieldset><legend>Color</legend>
  {#each names as [id, name]}<button aria-pressed={channel === id} onclick={() => (channel = id)}>{name}{#if !isStraight(curves[id])}<i></i>{/if}</button>{/each}
</fieldset>
<div class={['curve', channel]}>
  <svg bind:this={box} viewBox="0 0 255 255" role="group" aria-label="Curve" onpointerdown={press} onpointermove={(e) => { if (drag !== null) put(drag, ...place(e)); }} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)}>
    <path class="grid" d="M64 0V255M128 0V255M191 0V255M0 64H255M0 128H255M0 191H255M0 255L255 0" />
    <path class="line" d={path(points)} />
    {#each points as [x, y], i}
      <circle cx={x} cy={255 - y} r="6" role="slider" tabindex="0" aria-label="Point {i + 1} of {points.length}" aria-valuemin={0} aria-valuemax={255} aria-valuenow={y} aria-valuetext="{x} becomes {y}"
        onkeydown={(e) => key(e, i)} ondblclick={() => remove(i)} />
    {/each}
  </svg>
</div>
<p class="soft">Dark is on the left, bright on the right. Click to add a point and drag it up to brighten or down to darken. Double-click removes it.</p>
{#if !isStraight(points)}<button onclick={() => set(straight)}>Straighten this curve</button>{/if}

<style>
  fieldset { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; } legend { grid-column: 1 / -1; } fieldset button { padding-inline: 4px; }
  fieldset i { display: inline-block; width: 6px; height: 6px; margin-left: 5px; vertical-align: middle; background: var(--accent); }
  .curve { --ink: var(--text); border: 1px solid var(--line); background: var(--field); padding: 8px; }
  .red { --ink: #d33; } .green { --ink: #2a9d3f; } .blue { --ink: #3b78e7; }
  svg { display: block; width: 100%; aspect-ratio: 1; overflow: visible; touch-action: none; cursor: crosshair; user-select: none; -webkit-user-select: none; }
  path { fill: none; vector-effect: non-scaling-stroke; } .grid { stroke: var(--line); } .line { stroke: var(--ink); stroke-width: 2; }
  circle { fill: var(--field); stroke: var(--ink); stroke-width: 2; vector-effect: non-scaling-stroke; cursor: move; } circle:focus { outline: none; fill: var(--ink); }
</style>
