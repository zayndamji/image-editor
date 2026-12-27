<script lang="ts">
  import { resultSeconds } from '../lib/playlist';
  import type { Turn } from '../engine/video-protocol';
  import Slider from './Slider.svelte';
  import { timeText } from '../lib/video';
  import { editor, videoEngine, type Item } from './store.svelte';

  let skip = $state<string[]>([]), busy = $state(false), progress = $state(0), note = $state(''), stop: AbortController | null = null, turn = $state<Turn>('none'), seconds = $state(0.5);
  const chosen = $derived(editor.items.filter((i) => !skip.includes(i.id)));
  const length = (i: Item) => resultSeconds(editor.view(i).clip, i.video!.info.duration);
  function earlier(at: number) {
    const list = [...editor.items];
    [list[at - 1], list[at]] = [list[at], list[at - 1]];
    editor.items = list;
  }
  async function run() {
    busy = true;
    note = '';
    progress = 0;
    stop = new AbortController();
    try {
      const { blob, to, soundLost } = await (await videoEngine()).joinVideos(chosen.map((i) => ({ file: i.original, doc: i.doc, info: i.video!.info })), { turn, seconds }, (n) => { progress = n; }, stop.signal);
      const used = chosen.length, [item] = await editor.open([new File([blob], `joined.${to}`)], true);
      if (item) { item.fresh = true; skip = [...skip, item.id]; } // so joining again doesn't include the result
      note = `Joined ${used} clips into a new video. It is open now, ready to edit or save.${soundLost ? " This browser can't read the sound of some clips, so they are silent." : ''}`;
    } catch (e) { if (!stop.signal.aborted) note = (e as Error).message; } finally { busy = false; }
  }
  $effect(() => () => stop?.abort());
</script>

<fieldset>
  <legend>Clips, in order</legend>
  {#each editor.items as i, n (i.id)}
    <div class="line">
      <label><input type="checkbox" checked={!skip.includes(i.id)} disabled={busy} onchange={(e) => { skip = e.currentTarget.checked ? skip.filter((s) => s !== i.id) : [...skip, i.id]; }}><img src={i.thumb} alt=""><span>{i.name}<small>{timeText(length(i))}</small></span></label>
      {#if n}<button onclick={() => earlier(n)} disabled={busy} aria-label="Move {i.name} earlier" title="Move earlier">Up</button>{/if}
    </div>
  {/each}
</fieldset>
<label class="field">Between clips<select bind:value={turn} disabled={busy}><option value="none">Cut straight over</option><option value="cross">Blend into each other</option><option value="black">Fade through black</option></select></label>
{#if turn !== 'none'}<Slider label="Fade length" normal={0.5} value={seconds} min={0.1} max={3} step={0.1} unit="s" onchange={(v) => (seconds = v)} />{/if}
{#if busy}
  <p class="soft">Joining… {Math.round(progress * 100)}%</p>
  <progress value={progress} aria-label="Progress"></progress>
  <button onclick={() => stop?.abort()}>Stop</button>
{:else}<button class="main" onclick={run} disabled={chosen.length < 2}>{chosen.length < 2 ? 'Join clips' : `Join ${chosen.length} clips`}</button>{/if}
{#if chosen.length < 2}<p class="soft">Open at least two videos to join them.</p>
{:else}<p class="soft">{timeText(chosen.reduce((n, i) => n + length(i), 0) - (turn === 'cross' ? Math.min(seconds, Math.min(...chosen.map(length)) / 2) * (chosen.length - 1) : 0))} in total. Each clip keeps its own trim, crop, speed and volume. The first clip sets the size, and others get black bars if their shape differs.</p>{/if}
<p role="status">{note}</p>

<style>
  fieldset { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .line { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 40px; } .line button { padding: 2px 8px; }
  .line label { display: flex; align-items: center; gap: 8px; min-width: 0; } .line span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { display: block; color: var(--soft); font-variant-numeric: tabular-nums; }
  img { width: 36px; height: 28px; object-fit: contain; }
  progress { width: 100%; height: 6px; accent-color: var(--accent); }
</style>
