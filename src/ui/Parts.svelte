<script lang="ts">
  import { equalParts, joinPart, partsAt, partsWithout, keptParts, keptSeconds, moveSplit, setKept, splitAt, type VideoPart } from '../lib/parts';
  import { readTime, timeText } from '../lib/video';
  import Slider from './Slider.svelte';
  import { player } from './player.svelte';
  import { editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const duration = $derived(item.video!.info.duration), clip = $derived(editor.view(item).clip), parts = $derived(clip.parts), apart = $derived(keptParts(item.doc.clip, duration, true));
  let count = $state(2), note = $state(''), busy = $state(''), threshold = $state(-40), pause = $state(0.6), sensitivity = $state(50), finding = $state(false), progress = $state(0), stop: AbortController | null = null;
  const set = (label: string, next: VideoPart[]) => editor.edit(`parts-${label}`, (d, i) => (i === item ? { ...d, clip: { ...d.clip, parts: next } } : d));
  function split() {
    const next = splitAt(parts, duration, item.time);
    note = next === parts ? 'That is too close to a split or to the end.' : '';
    if (next !== parts) set(`split-${item.time}`, next);
  }
  /** Fills the list below with parts found in the video, to look over before applying. */
  async function find(what: 'quiet' | 'scenes') {
    busy = what === 'quiet' ? 'Listening' : 'Looking for new scenes';
    note = '';
    progress = 0;
    stop = new AbortController();
    try {
      const engine = await videoEngine(), watch = (p: number) => { progress = p; };
      const found = what === 'quiet' ? partsWithout(duration, await engine.findQuiet(item.original, threshold, pause, watch, stop.signal), 0.1)
        : partsAt(duration, await engine.findScenes(item.original, sensitivity, watch, stop.signal));
      if (found.length) { set(what, found); finding = false; } else note = what === 'quiet' ? 'There are no pauses that long and quiet.' : 'No new scenes were found.';
    } catch (e) { if (!stop.signal.aborted) note = (e as Error).message; } finally { busy = ''; }
  }
  async function saveApart() {
    busy = 'Saving the parts';
    note = '';
    progress = 0;
    stop = new AbortController();
    const list = apart, base = item.name.replace(/\.[^.]+$/, ''), files: { name: string; data: Uint8Array }[] = [];
    try {
      const { convertVideo } = await videoEngine();
      for (const [n, { start, end }] of list.entries()) {
        const doc = { ...item.doc, clip: { ...item.doc.clip, start, end, parts: [], fast: false } };
        const made = await convertVideo(item.original, doc, item.video!.info, item.output, (p) => { progress = (n + p) / list.length; }, stop.signal);
        files.push({ name: `${base}-${n + 1}.${made.to}`, data: new Uint8Array(await made.blob.arrayBuffer()) });
        if (files.reduce((sum, f) => sum + f.data.length, 0) > 1.5e9) throw new Error('These parts are too large for one zip. Compress the video first, or save fewer parts.');
      }
      editor.saveZip(files, `${base}-parts.zip`);
    } catch (e) { if (!stop.signal.aborted) note = (e as Error).message; } finally { busy = ''; }
  }
  $effect(() => () => stop?.abort());
</script>

<p>Split the video where you want, then choose the parts to keep.</p>
<div class="at">
  <label class="field">Split at<input type="text" inputmode="decimal" value={item.blank ? '' : timeText(item.time)} disabled={item.blank} onchange={(e) => { const t = readTime(e.currentTarget.value); if (t !== null) player.seek(t); e.currentTarget.value = timeText(item.time); }}></label>
  <button onclick={split} disabled={item.blank}>Split</button>
</div>
<div class="at">
  <label class="field">Equal parts<input type="number" min="2" max="50" value={count} disabled={item.blank} onchange={(e) => { const v = Math.round(e.currentTarget.valueAsNumber); if (v >= 2 && v <= 50 && duration / v > 0.2) count = v; else e.currentTarget.value = String(count); }}></label>
  <button disabled={item.blank} onclick={() => { note = ''; set('even', equalParts(duration, count)); }}>Split evenly</button>
</div>
<details bind:open={finding}>
  <summary>Find the parts for me</summary>
  <div class="find">
  {#if item.video!.info.sound}
    <Slider label="Quieter than" normal={-40} value={threshold} min={-70} max={-15} unit=" dB" onchange={(v) => (threshold = v)} />
    <Slider label="For at least" normal={0.6} value={pause} min={0.2} max={5} step={0.1} unit=" s" onchange={(v) => (pause = v)} />
    <button onclick={() => find('quiet')} disabled={!!busy || item.blank}>Leave out silent parts</button>
  {/if}
  <Slider label="Sensitivity" normal={50} value={sensitivity} min={0} max={100} onchange={(v) => (sensitivity = v)} />
  <button onclick={() => find('scenes')} disabled={!!busy || item.blank}>Split at new scenes</button>
  </div>
</details>
{#if parts.length}
  <ol>
    {#each parts as p, i}
      <li>
        <input type="checkbox" aria-label="Keep part {i + 1}" title="Keep part {i + 1}" checked={p.keep} onchange={(e) => { set(`keep-${i}`, setKept(parts, i, e.currentTarget.checked)); e.currentTarget.checked = editor.view(item).clip.parts[i].keep; }}>
        {#if i}<input type="text" inputmode="decimal" aria-label="Part {i + 1} starts at" value={timeText(p.from)} onchange={(e) => { const t = readTime(e.currentTarget.value); if (t !== null) { set(`move-${i}`, moveSplit(parts, i, t)); player.seek(t); } e.currentTarget.value = timeText(editor.view(item).clip.parts[i].from); }}>
        {:else}<span class="first">{timeText(p.from)}</span>{/if}
        <button class="show" onclick={() => player.seek(p.from)} aria-label="Go to part {i + 1}">{timeText(p.to - p.from)}{p.keep ? '' : ', left out'}</button>
        {#if i}<button class="join" onclick={() => set('join', joinPart(parts, i))} aria-label="Join part {i + 1} to the one before" title="Join to the part before">×</button>{/if}
      </li>
    {/each}
  </ol>
  <p>{timeText(keptSeconds({ ...clip, speed: 100 }, duration))} will be kept.</p>
{/if}
{#if note}<p role="alert">{note}</p>{/if}
{#if busy}
  <p class="soft">{busy}… {Math.round(progress * 100)}%</p>
  <progress value={progress} aria-label="Progress"></progress>
  <button onclick={() => stop?.abort()}>Stop</button>
{:else if apart.length > 1}<button onclick={saveApart} disabled={!!editor.draft}>Save {apart.length} parts as separate files</button>{/if}

<style>
  .at { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end; }
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  li { display: grid; grid-template-columns: auto 5.6em 1fr auto; align-items: center; gap: 10px; min-height: 44px; border-bottom: 1px solid var(--line); }
  li input[type='text'] { padding: 4px 8px; } .first { padding-left: 9px; font-variant-numeric: tabular-nums; }
  .show { border: 0; background: none; text-align: left; padding: 6px 0; font-variant-numeric: tabular-nums; } .show:hover { text-decoration: underline; }
  .join { border: 0; background: none; padding: 4px 8px; color: var(--soft); font-size: 17px; }
  .find { display: grid; gap: 14px; margin-top: 14px; } summary { cursor: pointer; } .find button + :global(*) { margin-top: 6px; }
  @media (pointer: coarse) { li input[type='checkbox'] { width: 24px; height: 24px; } .join { min-width: 40px; } }
  p { margin: 0; } progress { width: 100%; height: 6px; accent-color: var(--accent); }
</style>
