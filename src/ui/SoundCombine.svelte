<script lang="ts">
  import { timeText } from '../lib/video';
  import Slider from './Slider.svelte';
  import { sounds, type Sound } from './sounds.svelte';

  /** Joining the open sounds one after another, or playing them at the same time. */
  let { mode, choose }: { mode: 'join' | 'mix'; choose: () => void } = $props();
  let problem = $state('');
  /** Kept by id, so that settings stay with their sound. */
  let skip = $state<Record<string, boolean>>({}), offset = $state<Record<string, number>>({}), level = $state<Record<string, number>>({});
  const fade = $derived(sounds.crossfade), list = $derived(sounds.ordered), used = $derived(list.filter((s) => !skip[s.id]));
  const length = $derived(mode === 'mix' ? Math.max(0, ...used.map((s) => (offset[s.id] ?? 0) + s.seconds))
    : used.reduce((n, s) => n + s.seconds, 0) - used.slice(1).reduce((n, s, i) => n + Math.min(fade, used[i].seconds / 2, s.seconds / 2), 0));
  async function make() {
    problem = '';
    const parts = used.map((sound: Sound) => ({ sound, offset: offset[sound.id] ?? 0, db: level[sound.id] ?? 0 }));
    problem = await sounds.combine(parts, mode === 'join' ? { mode, fade } : { mode }, mode === 'join' ? 'joined' : 'mix');
  }
</script>

<p class="soft">{mode === 'join' ? 'Plays the open sounds one after another, as a new sound.' : 'Plays the open sounds at the same time, as a new sound.'} Your edits are included.</p>
<ol>
  {#each list as s, i (s.id)}
    <li>
      <label class="check"><input type="checkbox" checked={!skip[s.id]} onchange={(e) => (skip[s.id] = !e.currentTarget.checked)}> <span>{s.name}<small>{timeText(s.seconds)}</small></span></label>
      {#if mode === 'join'}
        <span class="order">
          <button aria-label="Move {s.name} up" onclick={() => sounds.move(s, -1)} disabled={i === 0}>Up</button>
          <button aria-label="Move {s.name} down" onclick={() => sounds.move(s, 1)} disabled={i === list.length - 1}>Down</button>
        </span>
      {:else if !skip[s.id]}
        <div class="pair">
          <label class="field">Starts at (seconds)<input type="number" min="0" step="0.1" aria-label="Start of {s.name} in seconds" value={offset[s.id] ?? 0} onchange={(e) => (offset[s.id] = Math.max(0, e.currentTarget.valueAsNumber || 0))}></label>
          <label class="field">Volume (dB)<input type="number" min="-40" max="20" step="1" aria-label="Volume of {s.name} in dB" value={level[s.id] ?? 0} onchange={(e) => (level[s.id] = Math.min(20, Math.max(-40, e.currentTarget.valueAsNumber || 0)))}></label>
        </div>
      {/if}
    </li>
  {/each}
</ol>
{#if list.length}<button onclick={choose}>Add sounds</button>{/if}
{#if mode === 'join'}<Slider label="Crossfade" value={fade} min={0} max={10} step={0.1} unit="s" onchange={(v) => (sounds.crossfade = v)} />{/if}
{#if used.length < 2}<p class="soft">Open at least two sounds.</p>{:else}<p class="soft">The result will be {timeText(length)} long.</p>{/if}
<button class="main" onclick={make} disabled={used.length < 2 || sounds.combining}>{sounds.combining ? 'Making it…' : `${mode === 'join' ? 'Join' : 'Mix'}${used.length < 2 ? '' : ` ${used.length}`} sounds`}</button>
{#if problem}<p role="alert">{problem}</p>{/if}

<style>
  ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  li { border-bottom: 1px solid var(--line); padding: 8px 0; display: grid; gap: 6px; }
  li span { min-width: 0; overflow-wrap: anywhere; } small { display: block; color: var(--soft); font-variant-numeric: tabular-nums; }
  .order { display: flex; gap: 6px; } .order button { padding: 2px 10px; }
  input[type='number'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; }
</style>
