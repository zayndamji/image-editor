<script lang="ts">
  import type { Steady } from '../lib/doc';
  import Slider from './Slider.svelte';
  import { editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const steady = $derived(editor.view(item).steady);
  let busy = $state(false), progress = $state(0), note = $state(''), stop: AbortController | null = null;
  const set = (label: string, next: Steady | null) => editor.edit(`steady-${label}`, (d, i) => (i === item ? { ...d, steady: next } : d));
  async function measure() {
    busy = true;
    note = '';
    progress = 0;
    stop = new AbortController();
    try {
      const path = await (await videoEngine()).measureShaking(item.original, (n) => { progress = n; }, stop.signal);
      set('measure', { path, strength: 50, most: 12 });
    } catch (e) { if (!stop.signal.aborted) note = (e as Error).message; } finally { busy = false; }
  }
  $effect(() => () => stop?.abort());
</script>

<p>Takes out the shaking of a camera held in the hand. The picture is enlarged a little to hide its moving edges.</p>
{#if busy}
  <p class="soft">Measuring the shaking… {Math.round(progress * 100)}%</p>
  <progress value={progress} aria-label="Progress"></progress>
  <button onclick={() => stop?.abort()}>Stop</button>
{:else if steady}
  <Slider label="Smoothness" normal={50} value={steady.strength} min={5} max={100} onchange={(strength) => set('strength', { ...steady, strength })} />
  <Slider label="Enlarge at most" normal={12} value={steady.most} min={2} max={30} unit="%" onchange={(most) => set('most', { ...steady, most })} />
  <p class="soft">Play the video to see it. Where the shaking is too strong for this, more of it stays.</p>
{:else}<button class="main" onclick={measure} disabled={item.blank}>Measure the shaking</button>
  <p class="soft">It reads the whole video once, and nothing changes until you apply it.</p>{/if}
{#if note}<p role="alert">{note}</p>{/if}

<style>p { margin: 0; } progress { width: 100%; height: 6px; accent-color: var(--accent); }</style>
