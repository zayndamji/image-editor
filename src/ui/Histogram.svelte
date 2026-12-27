<script lang="ts">
  import type { Histogram } from '../lib/histogram';

  let { data }: { data: Histogram } = $props();
  // Spikes at pure black or white would flatten everything else, so the height comes from the rest.
  const top = $derived(Math.max(1, ...data.light.slice(3, 253), ...data.red.slice(3, 253), ...data.green.slice(3, 253), ...data.blue.slice(3, 253)));
  const path = (counts: Uint32Array) => 'M' + Array.from(counts, (n, i) => `${i} ${(64 - Math.min(1, n / top) * 62).toFixed(1)}`).join('L');
  const share = (n: number) => `${((n / Math.max(1, data.total)) * 100).toFixed(n && n / data.total < 0.1 ? 1 : 0)}%`;
  const text = $derived(`${share(data.light[0])} pure black, ${share(data.light[255])} pure white`);
</script>

<figure>
  <svg viewBox="0 0 255 64" preserveAspectRatio="none" role="img" aria-label="Histogram: {text}">
    <path class="all" d="{path(data.light)}L255 64L0 64Z" />
    <path class="r" d={path(data.red)} /><path class="g" d={path(data.green)} /><path class="b" d={path(data.blue)} />
  </svg>
  <figcaption class="soft">{text}</figcaption>
</figure>

<style>
  figure { margin: 0; display: grid; gap: 4px; }
  svg { width: 100%; height: 72px; border-bottom: 1px solid var(--line); }
  path { fill: none; stroke-width: 1; vector-effect: non-scaling-stroke; }
  .all { fill: var(--soft); opacity: 0.3; } .r { stroke: #e0454a; } .g { stroke: #2f9e55; } .b { stroke: #3d7be0; }
  figcaption { font-size: 12px; }
</style>
