<script lang="ts">
  import { keptParts, keptSeconds } from '../lib/parts';
  import { aimBelow, formatShare, rateText, readTime, timeText, videoBitrate, videoSetups, type Clip } from '../lib/video';
  import { layout } from '../lib/layout';
  import { player } from './player.svelte';
  import Slider from './Slider.svelte';
  import { sounds } from './sounds.svelte';
  import { tabs } from './tabs.svelte';
  import { download, editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const s = $derived(editor.settings.video), info = $derived(item.video!.info), clip = $derived(editor.view(item).clip), range = $derived(player.range(item));
  const setup = $derived(videoSetups.find((p) => p.quality === s.quality && s.mode === 'quality' && s.format !== 'gif'));
  const done = $derived(!!item.output && !!item.current && JSON.stringify(item.output) === JSON.stringify(editor.settings));
  const verb = $derived(s.format === 'gif' ? 'Make a GIF' : 'Compress'), out = $derived(layout(item.doc, item.w, item.h).out);
  const rate = $derived(videoBitrate(s.quality, out.w, out.h, info.fps) * (s.format === 'gif' ? 1 : formatShare[s.format])), aim = $derived(s.format === 'gif' ? rate : aimBelow(info.bitrate, info.codec, s.format, s.quality)), limited = $derived(editor.settings.neverLarger && rate > aim);
  const setClip = (change: Partial<Clip>) => editor.edit(`clip-${Object.keys(change)}`, (d, i) => (i === item ? { ...d, clip: { ...d.clip, ...change } } : d));
  function edge(name: 'start' | 'end', time: number | null) {
    if (time === null) return;
    if (name === 'start') setClip({ start: Math.min(Math.max(0, time), info.duration - 0.1), ...(time >= range.end && { end: null }) });
    else setClip({ end: time >= info.duration ? null : Math.max(0.1, time), ...(time <= range.start && { start: 0 }) });
    player.seek(time);
  }
  const setAll = (change: Partial<Clip>) => editor.edit(`clip-${Object.keys(change)}`, (d) => ({ ...d, clip: { ...d.clip, ...change } }));
  const kept = $derived(keptSeconds({ ...clip, speed: 100 }, info.duration)), length = $derived(kept / (clip.speed / 100));
  $effect(() => player.tune(clip.speed, clip.volume));
  async function openSound() {
    busy = true;
    note = '';
    try {
      const list = keptParts(clip, info.duration), { speed, volume } = clip, webm = info.kind === 'webm' || info.kind === 'mkv', kind = webm ? 'ogg' as const : 'm4a' as const;
      const problem = await sounds.open(new File([item.original], `${item.name.replace(/\.[^.]+$/, '')}.${kind}`), kind, true);
      if (problem) { note = problem; return; }
      const sound = sounds.chosen!;
      sound.fresh = true;
      // From the back, so that the times of what comes before stay right.
      for (let i = list.length - 1; i > 0; i--) sound.apply({ type: 'remove', from: list[i - 1].end, to: list[i].start });
      const out = list.reduce((n, p, i) => n + (i ? p.start - list[i - 1].end : 0), 0), { start } = list[0], end = list.at(-1)!.end;
      if (start > 0 || end < info.duration) sound.apply({ type: 'keep', from: start, to: end - out });
      if (speed !== 100) sound.apply({ type: 'speed', percent: speed });
      if (volume) sound.apply({ type: 'volume', db: volume });
      player.pause();
      tabs.now = 'audio';
    } finally { busy = false; }
  }
  const firefox = /Firefox/.test(navigator.userAgent);
  let busy = $state(false), note = $state('');
  async function frame(open: boolean) {
    busy = true;
    note = '';
    try {
      const time = item.time, png = await (await videoEngine()).videoFrame(item.original, time, item.doc, info);
      const name = `${item.name.replace(/\.[^.]+$/, '')}-${timeText(time).replace(':', 'm').replace(':', 'm')}s.png`;
      if (open) return void (await editor.open([new File([png], name)], true));
      const url = URL.createObjectURL(png);
      download(url, name);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { note = (e as Error).message; } finally { busy = false; }
  }
</script>

{#if editor.tool === 'compress'}
  <fieldset class="setups"><legend>Setup</legend>
    {#each videoSetups as p}<button aria-pressed={setup === p} onclick={() => editor.setVideo({ mode: 'quality', quality: p.quality, ...(s.format === 'gif' && { format: 'webm' }) })}>{p.name}</button>{/each}
  </fieldset>
  <p class="soft">{setup ? setup.note : 'Your own settings.'}</p>
  <label class="field">Format
    <select value={s.format} onchange={(e) => editor.setVideo({ format: e.currentTarget.value as typeof s.format })}><option value="av1">AV1 (smallest, slower)</option><option value="webm">WebM (small, quicker)</option><option value="mp4">MP4 (plays everywhere)</option><option value="gif">GIF (short clips, no sound)</option></select>
  </label>
  {#if s.format === 'av1'}<p class="soft">A WebM with a newer kind of picture. Plays in Chrome, Edge and Firefox, but on Apple devices only on recent ones.</p>{/if}
  {#if s.format === 'webm'}<p class="soft">About 40% smaller than MP4 at the same quality. Plays in browsers and most apps, but not in some players and messaging apps, such as QuickTime.</p>
    {#if firefox}<p>Firefox makes WebM slowly, and often larger. Choose MP4 here, or use Edge, Chrome or Safari.</p>{/if}{/if}
  {#if s.format === 'gif'}
    <label class="field">Width in pixels, at most<input type="number" min="16" max="2000" value={s.width} onchange={(e) => { const v = Math.round(e.currentTarget.valueAsNumber); if (v >= 16 && v <= 2000) editor.setVideo({ width: v }); else e.currentTarget.value = String(s.width); }}></label>
    <Slider label="Frames per second" value={s.fps} min={2} max={30} onchange={(fps) => editor.setVideo({ fps })} />
    {#if length > 15}<p>This is {timeText(length)} long, so the GIF will be very large. Trim it first.</p>{/if}
  {:else}
    <fieldset>
      <legend>Aim for</legend>
      <label><input type="radio" name="mode" checked={s.mode === 'quality'} onchange={() => editor.setVideo({ mode: 'quality' })}> A quality</label>
      <label><input type="radio" name="mode" checked={s.mode === 'size'} onchange={() => editor.setVideo({ mode: 'size' })}> A file size</label>
    </fieldset>
    {#if s.mode === 'size'}
      <label class="field">Largest size in MB<input type="number" min="0.05" step="any" value={s.targetMB} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.05) editor.setVideo({ targetMB: v }); else e.currentTarget.value = String(s.targetMB); }}></label>
      <label class="check"><input type="checkbox" checked={s.shrink} onchange={(e) => editor.setVideo({ shrink: e.currentTarget.checked })}> Make the picture smaller if quality would get poor</label>
      <p class="soft">It may take a few tries to land under this size.</p>
    {:else}
      <Slider label="Quality" value={s.quality} min={1} max={100} onchange={(quality) => editor.setVideo({ quality })} />
      <label class="check"><input type="checkbox" checked={editor.settings.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Always smaller than the original</label>
      <p class="soft">{limited ? `The original is only ${rateText(info.bitrate)}, so this aims for about ${rateText(aim)}.` : `Usually about ${rateText(rate)}, less for calm videos. The original is ${rateText(info.bitrate)}.`}</p>
    {/if}
  {/if}
  {#if info.hdr}<p class="soft">This is an HDR video. The result has standard colors, which look right on every screen.</p>{/if}
  {#if item.working}<button onclick={() => editor.stop(item)}>Stop</button>
  {:else if editor.items.length > 1}
    <button class="main" onclick={() => editor.compress(true)}>Compress all ({editor.items.length} {editor.words})</button>
    <button onclick={() => editor.compress(false)} disabled={done}>{done ? 'This video is done' : 'Only this video'}</button>
  {:else}<button class="main" onclick={() => editor.compress(false)} disabled={done}>{done ? 'Done' : verb}</button>{/if}
  {#if item.output && !item.working}<button onclick={() => editor.change(() => { item.output = null; })}>Undo compression</button>{/if}
  <p class="soft">Location and camera details are removed.</p>

{:else if editor.tool === 'trim'}
  <div class="pair">
    {#each [['start', 'Start', range.start], ['end', 'End', range.end]] as const as [name, label, value]}
      <div class="field"><label class="field">{label}<input type="text" inputmode="decimal" value={timeText(value)} onchange={(e) => { edge(name, readTime(e.currentTarget.value)); e.currentTarget.value = timeText(player.range(item)[name]); }}></label>
        <button onclick={() => edge(name, item.time)}>{label} here</button></div>
    {/each}
  </div>
  <p>{timeText(range.end - range.start)} will be kept.</p>
  <label class="check"><input type="checkbox" checked={clip.fast} onchange={(e) => setClip({ fast: e.currentTarget.checked })}> Fast, without losing quality</label>
  <p class="soft">{clip.fast ? 'Copies the video as it is. It can only cut at certain frames, so up to a few seconds more may be cut off at each end. Other edits and compressing turn this off.' : 'Cuts at exactly these times, and saves the video again in high quality.'}</p>

{:else if editor.tool === 'sound'}
  {#if info.sound}
    <label class="check"><input type="checkbox" checked={clip.mute} onchange={(e) => { setAll({ mute: e.currentTarget.checked }); }}> Remove the sound</label>
    {#if !clip.mute}<Slider label="Volume" value={clip.volume} min={-30} max={20} step={0.5} unit="dB" onchange={(volume) => setAll({ volume })} />{/if}
    <p class="soft">On its own, this keeps the picture exactly as it is.{clip.volume > 0 ? ' Parts that were already loud can sound distorted.' : ''}</p>
    <button onclick={openSound} disabled={busy || !!editor.draft}>{busy ? 'Opening…' : 'Open the sound in Audio'}</button>
    <p class="soft">There you can cut it, or save it as MP3. It keeps this video's cuts, speed and volume.</p>
    {#if note}<p role="alert">{note}</p>{/if}
  {:else}<p>This video has no sound.</p>{/if}

{:else if editor.tool === 'speed'}
  <Slider label="Speed" value={clip.speed} min={25} max={400} step={5} unit="%" onchange={(speed) => setAll({ speed })} />
  <p>{timeText(kept)} becomes {timeText(kept / (clip.speed / 100))}</p>
  <p class="soft">{info.sound && !clip.mute ? 'Voices and music keep their pitch. ' : ''}Play the video to try it.{clip.speed < 60 ? ' Slowed down this much, movement can look uneven.' : ''}</p>

{:else if editor.tool === 'snapshot'}
  <p>Pause on the moment you want. This saves the picture at {timeText(item.time)}, with your crop and other edits.</p>
  <button class="main" onclick={() => frame(false)} disabled={busy}>Save as PNG</button>
  <button onclick={() => frame(true)} disabled={busy}>Open as an image</button>
  <p class="soft">Opened as an image, it can use every image tool.</p>
  {#if note}<p role="alert">{note}</p>{/if}
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .setups legend { grid-column: 1 / -1; }
  input[type='text'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  .pair > .field { gap: 6px; align-content: start; }
  p { margin: 0; }
</style>
