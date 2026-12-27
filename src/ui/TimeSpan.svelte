<script lang="ts">
  import { showsAt, type Timed } from '../lib/doc';
  import { readTime, timeText } from '../lib/video';
  import type { Item } from './store.svelte';

  /** Chooses when something shows in a video. `name` is what it is about, such as "This text". */
  let { item, value, name, onchange }: { item: Item; value: Timed; name: string; onchange: (change: Timed) => void } = $props();
  const duration = $derived(item.video!.info.duration), on = $derived(value.from !== undefined || value.to !== undefined);
  const from = $derived(value.from ?? 0), to = $derived(Math.min(value.to ?? duration, duration));
  const least = 0.1;
  function set(edge: 'from' | 'to', time: number | null) {
    if (time === null) return;
    if (edge === 'from') { const at = Math.min(Math.max(0, time), duration - least); onchange({ from: at, to: at >= to ? duration : to }); }
    else { const at = Math.min(Math.max(least, time), duration); onchange({ from: at <= from ? 0 : from, to: at }); }
  }
  function toggle(yes: boolean) {
    const at = Math.min(item.time, duration - least);
    onchange(yes ? { from: at, to: Math.min(duration, at + 3) } : { from: undefined, to: undefined });
  }
</script>

<label class="check"><input type="checkbox" checked={on} disabled={item.blank} title={item.blank ? 'Set once a video is open' : undefined} onchange={(e) => toggle(e.currentTarget.checked)}> Only part of the time</label>
{#if on}
  <div class="pair">
    {#each [['from', 'From', from], ['to', 'Until', to]] as const as [edge, label, time]}
      <div class="field"><label class="field">{label}<input type="text" inputmode="decimal" value={timeText(time)} onchange={(e) => { set(edge, readTime(e.currentTarget.value)); e.currentTarget.value = timeText(edge === 'from' ? from : to); }}></label>
        <button onclick={() => set(edge, item.time)}>{label} here</button></div>
    {/each}
  </div>
  {#if !showsAt(value, item.time)}<p class="soft">{name} doesn't show at {timeText(item.time)}, where the video is now.</p>{/if}
{/if}

<style>
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  .pair > .field { gap: 6px; align-content: start; }
  p { margin: 0; }
</style>
