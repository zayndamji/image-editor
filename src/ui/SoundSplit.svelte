<script lang="ts">
  import { splitAtPauses, splitByTime, splitEqual } from '../lib/audio/combine';
  import { timeText } from '../lib/video';
  import Slider from './Slider.svelte';
  import { sounds, type Sound } from './sounds.svelte';

  /** Saves the sound as several files in one zip. */
  let { sound }: { sound: Sound } = $props();
  let by = $state<'time' | 'parts' | 'pauses'>('parts'), chosenEach = $state<number | null>(null), count = $state(2), threshold = $state(-40), pause = $state(1);
  /** A minute, or half of a sound that is shorter than that. */
  const each = $derived(chosenEach ?? (sound.seconds > 60 ? 60 : Math.max(1, Math.ceil(sound.seconds / 2))));
  const spans = $derived.by(() => {
    if (by === 'time') return splitByTime(sound.seconds, Math.max(1, each));
    if (by === 'parts') return splitEqual(sound.seconds, count);
    const b = sound.view?.buffer;
    return b ? splitAtPauses(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i) as Float32Array<ArrayBuffer>), b.sampleRate, threshold, pause) : [];
  });
  const ways = [['parts', 'Equal'], ['time', 'By length'], ['pauses', 'At pauses']] as const;
</script>

<fieldset class="ways"><legend>Split into parts</legend>{#each ways as [id, name]}<button aria-pressed={by === id} onclick={() => (by = id)}>{name}</button>{/each}</fieldset>
{#if by === 'parts'}<Slider label="Number of parts" value={count} min={2} max={50} onchange={(v) => (count = Math.round(v))} />
{:else if by === 'time'}<label class="field">Seconds in each part<input type="number" min="1" step="1" value={each} onchange={(e) => (chosenEach = e.currentTarget.valueAsNumber ? Math.max(1, e.currentTarget.valueAsNumber) : null)}></label>
{:else}
  <Slider label="Quieter than" value={threshold} min={-70} max={-15} step={1} unit="dB" onchange={(v) => (threshold = v)} />
  <Slider label="Shortest pause" value={pause} min={0.2} max={5} step={0.1} unit="s" onchange={(v) => (pause = v)} />
{/if}
<p class="soft" role="status">{spans.length === 1 ? 'One part, so there is nothing to split.' : `${spans.length} files, ${timeText(Math.min(...spans.map((s) => s.to - s.from)))} to ${timeText(Math.max(...spans.map((s) => s.to - s.from)))} each.`}</p>
<p class="soft">They are saved in the format chosen under Compress and convert, or else like the original.</p>
<button class="main" onclick={() => sound.split(spans)} disabled={spans.length < 2 || spans.length > 500 || sound.working}>Save {spans.length} files as zip</button>
{#if sound.working}<button onclick={() => sound.stop()}>Stop</button>{/if}

<style>
  .ways { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .ways legend { grid-column: 1 / -1; } .ways button { padding-inline: 4px; }
  input { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; }
</style>
