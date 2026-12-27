<script lang="ts">
  import { fileSize } from '../lib/files';
  import { outputBytes, soundRates, soundSetups } from '../lib/sound';
  import { readTime, timeText } from '../lib/video';
  import { longEngine, sounds, type LongSound } from './sounds.svelte';
  import { download } from './store.svelte';

  /** A sound too long to edit, which can still be cut and converted. Gone with its file, so nothing it made stays. */
  let { long }: { long: LongSound } = $props();
  const { file, info } = $derived(long), s = $derived(long.settings), setup = $derived(soundSetups.find((p) => p.format === s.format)!);
  let from = $state(0), end = $state<number | null>(null), same = $state(false), busy = $state(false), progress = $state(0), note = $state(''), stop: AbortController | null = null;
  const to = $derived(end ?? info.seconds), about = $derived(same ? Math.round(((to - from) * info.bitrate) / 8) : outputBytes(s, to - from, info.rate, info.channels));
  function edge(name: 'from' | 'to', text: string) {
    const t = readTime(text);
    if (t === null) return;
    if (name === 'from') from = Math.min(Math.max(0, t), to - 0.1); else end = t >= info.seconds ? null : Math.max(from + 0.1, t);
  }
  async function make() {
    busy = true;
    note = '';
    progress = 0;
    stop = new AbortController();
    try {
      const { blob, format } = await (await longEngine()).convertLong(file, info, same ? null : s, from, to, s.tags, (n) => { progress = n; }, stop.signal);
      const url = URL.createObjectURL(blob);
      download(url, `${file.name.replace(/\.[^.]+$/, '')}${from > 0 || end !== null || same ? '-cut' : ''}.${format === 'opus' ? 'ogg' : format}`);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      note = `Saved, ${fileSize(blob.size)}.`;
    } catch (e) { if (!stop.signal.aborted) note = (e as Error).message; } finally { busy = false; }
  }
  $effect(() => () => stop?.abort());
</script>

<div class="scroll too-long">
<div class="empty">
  <h2>{file.name} is too long to edit</h2>
  <p>It lasts {timeText(info.seconds)}. About 35 minutes in stereo is the most this editor can hold at once. You can still cut it and save it as another kind of file.</p>
  <div class="pair">
    <label class="field">Start<input type="text" inputmode="decimal" value={timeText(from)} disabled={busy} onchange={(e) => { edge('from', e.currentTarget.value); e.currentTarget.value = timeText(from); }}></label>
    <label class="field">End<input type="text" inputmode="decimal" value={timeText(to)} disabled={busy} onchange={(e) => { edge('to', e.currentTarget.value); e.currentTarget.value = timeText(to); }}></label>
  </div>
  {#if info.same}<label class="check"><input type="checkbox" bind:checked={same} disabled={busy}> Only cut it, without losing quality</label>{/if}
  {#if !same}
    <div class="pair">
      <label class="field">Format<select value={s.format} disabled={busy} onchange={(e) => { const p = soundSetups.find((x) => x.format === e.currentTarget.value)!; sounds.setFormat(p); }}>{#each soundSetups as p}<option value={p.format}>{p.name}</option>{/each}</select></label>
      {#if setup.kbps}<label class="field">Data rate<select value={s.kbps} disabled={busy} onchange={(e) => sounds.setOutput({ kbps: Number(e.currentTarget.value) })}>{#each soundRates as k}<option value={k}>{k} kbps</option>{/each}</select></label>{/if}
    </div>
    <label class="check"><input type="checkbox" checked={s.mono} disabled={busy} onchange={(e) => sounds.setOutput({ mono: e.currentTarget.checked })}> Mono (enough for speech)</label>
  {/if}
  <label class="check"><input type="checkbox" checked={s.tags} disabled={busy} onchange={(e) => sounds.setOutput({ tags: e.currentTarget.checked })}> Keep title, artist and cover</label>
  <p class="soft">{timeText(to - from)}, about {fileSize(about)}. The original is {fileSize(file.size)}.</p>
  {#if busy}<progress value={progress} aria-label="Progress"></progress>{/if}
  {#if note}<p role="status">{note}</p>{/if}
  <p class="start">{#if busy}<button onclick={() => stop?.abort()}>Stop, {Math.round(progress * 100)}%</button>{:else}<button class="main" onclick={make}>Save</button>{/if}
    <button onclick={() => (sounds.long = sounds.long.filter((l) => l !== long))} disabled={busy}>Close</button></p>
</div>
</div>

<style>
  .scroll { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; }
  .empty { display: grid; gap: 14px; } .empty h2, .empty p { margin: 0 !important; overflow-wrap: anywhere; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .start { display: flex; gap: 8px; }
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  progress { width: 100%; height: 6px; accent-color: var(--accent); }
  /* On phones there isn't room for this and the tools, none of which can be used on it. */
  @media (max-width: 800px) { :global(.shell:has(.too-long) > aside), :global(.shell:has(.too-long) .tools) { display: none; } :global(.shell.shell:has(.too-long)) { grid-template-rows: minmax(0, 1fr) 0 0 auto; } }
</style>
