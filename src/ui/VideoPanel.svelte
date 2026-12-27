<script lang="ts">
  import { keptParts, keptSeconds } from '../lib/parts';
  import { resultSeconds } from '../lib/playlist';
  import { repaints } from '../lib/doc';
  import { aimBelow, formatShare, rateText, readTime, timeText, videoBitrate, videoSetups, type Clip } from '../lib/video';
  import { layout } from '../lib/layout';
  import { player } from './player.svelte';
  import Slider from './Slider.svelte';
  import { sounds } from './sounds.svelte';
  import { tabs } from './tabs.svelte';
  import { editor, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const s = $derived(editor.settings.video), info = $derived(item.video!.info), clip = $derived(editor.view(item).clip), range = $derived(player.range(item));
  const setup = $derived(videoSetups.find((p) => p.quality === s.quality && s.mode === 'quality' && s.format !== 'gif'));
  const done = $derived(!!item.output && !!item.current && JSON.stringify(item.output) === JSON.stringify(editor.settings));
  /** Nothing that would need the picture to be made again. */
  const plain = $derived.by(() => { const { doc } = item, c = doc.clip; return !repaints(doc) && !doc.music.length && c.speed === 100 && c.direction === 'forwards' && c.times === 1 && !c.holds.length && !c.fadeIn && !c.fadeOut && keptParts(c, info.duration).length === 1 && (c.fast || (c.start === 0 && c.end === null)); });
  const verb = $derived(s.format === 'gif' ? 'Make a GIF' : s.mode === 'copy' ? 'Convert' : 'Compress'), out = $derived(layout(item.doc, item.w, item.h).out);
  const rate = $derived(videoBitrate(s.quality, out.w, out.h, info.fps) * (s.format === 'gif' ? 1 : formatShare[s.format])), aim = $derived(s.format === 'gif' ? rate : aimBelow(info.bitrate, info.codec, s.format, s.quality)), limited = $derived(editor.settings.neverLarger && rate > aim);
  const setClip = (change: Partial<Clip>) => editor.edit(`clip-${Object.keys(change)}`, (d, i) => (i === item ? { ...d, clip: { ...d.clip, ...change } } : d));
  function edge(name: 'start' | 'end', time: number | null) {
    if (time === null) return;
    if (name === 'start') setClip({ start: Math.min(Math.max(0, time), info.duration - 0.1), ...(time >= range.end && { end: null }) });
    else setClip({ end: time >= info.duration ? null : Math.max(0.1, time), ...(time <= range.start && { start: 0 }) });
    player.seek(time);
  }
  const setAll = (change: Partial<Clip>) => editor.edit(`clip-${Object.keys(change)}`, (d) => ({ ...d, clip: { ...d.clip, ...change } }));
  const kept = $derived(keptSeconds({ ...clip, speed: 100 }, info.duration)), length = $derived(resultSeconds(clip, info.duration));
  let still = $state(2);
  const half = $derived(Math.max(0.5, Math.min(10, Math.floor(length * 5) / 10)));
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
</script>

{#if editor.tool === 'compress'}
  <fieldset class="setups"><legend>Setup</legend>
    {#each videoSetups as p}<button aria-pressed={setup === p} onclick={() => editor.setVideo({ mode: 'quality', quality: p.quality, ...(s.format === 'gif' && { format: 'webm' }) })}>{p.name}</button>{/each}
  </fieldset>
  <p class="soft">{setup ? setup.note : 'Your own settings.'}</p>
  <label class="field">Format
    <select value={s.format} onchange={(e) => editor.setVideo({ format: e.currentTarget.value as typeof s.format })}><option value="av1">AV1 (smallest, slower)</option><option value="webm">WebM (small, quicker)</option><option value="mp4">MP4 (plays everywhere)</option><option value="mov">MOV (for Apple apps)</option><option value="mkv">MKV</option><option value="gif">GIF (short clips, no sound)</option></select>
  </label>
  {#if s.format === 'av1'}<p class="soft">A WebM with a newer kind of picture. Plays in Chrome, Edge and Firefox, but on Apple devices only on recent ones.</p>{/if}
  {#if s.format === 'webm'}<p class="soft">About 40% smaller than MP4 at the same quality. Plays in browsers and most apps, but not in some players and messaging apps, such as QuickTime.</p>
    {#if firefox}<p>Firefox makes WebM slowly, and often larger. Choose MP4 here, or use Edge, Chrome or Safari.</p>{/if}{/if}
  {#if s.format === 'gif'}
    <label class="field">Width in pixels, at most<input type="number" min="16" max="2000" value={s.width} onchange={(e) => { const v = Math.round(e.currentTarget.valueAsNumber); if (v >= 16 && v <= 2000) editor.setVideo({ width: v }); else e.currentTarget.value = String(s.width); }}></label>
    <Slider label="Frames per second" value={s.fps} min={2} max={30} onchange={(fps) => editor.setVideo({ fps })} />
    <details><summary>More</summary><div class="more">
      <Slider label="Colors" value={s.colors} min={2} max={256} onchange={(colors) => editor.setVideo({ colors })} />
      <label class="check"><input type="checkbox" checked={s.dither} onchange={(e) => editor.setVideo({ dither: e.currentTarget.checked })}> Mix dots for smoother colors</label>
      <label class="field">Plays<select value={s.loops} onchange={(e) => editor.setVideo({ loops: Number(e.currentTarget.value) })}><option value={0}>Without end</option><option value={1}>Once</option><option value={2}>Twice</option><option value={3}>3 times</option><option value={5}>5 times</option><option value={10}>10 times</option></select></label>
      <p class="soft">Fewer colors and no dots make a smaller file.</p>
    </div></details>
    {#if length > 15}<p>This is {timeText(length)} long, so the GIF will be very large. Trim it first.</p>{/if}
  {:else}
    <fieldset>
      <legend>Aim for</legend>
      <label><input type="radio" name="mode" checked={s.mode === 'quality'} onchange={() => editor.setVideo({ mode: 'quality' })}> A quality</label>
      <label><input type="radio" name="mode" checked={s.mode === 'size'} onchange={() => editor.setVideo({ mode: 'size' })}> A file size</label>
      <label><input type="radio" name="mode" checked={s.mode === 'copy'} onchange={() => editor.setVideo({ mode: 'copy' })}> The same quality, only another kind of file</label>
    </fieldset>
    {#if s.mode === 'copy'}
      <p class="soft">{plain ? 'Quick, and nothing is lost. The file stays about as large.' : 'Your edits change the picture, so it has to be made again. Choose a quality instead.'}</p>
    {:else if s.mode === 'size'}
      <label class="field">Largest size in MB<input type="number" min="0.05" step="any" value={s.targetMB} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.05) editor.setVideo({ targetMB: v }); else e.currentTarget.value = String(s.targetMB); }}></label>
      <label class="check"><input type="checkbox" checked={s.shrink} onchange={(e) => editor.setVideo({ shrink: e.currentTarget.checked })}> Make the picture smaller if quality would get poor</label>
      <p class="soft">It may take a few tries to land under this size.</p>
    {:else}
      <Slider label="Quality" value={s.quality} min={1} max={100} onchange={(quality) => editor.setVideo({ quality })} />
      <label class="check"><input type="checkbox" checked={editor.settings.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Always smaller than the original</label>
      <p class="soft">{limited ? `The original is only ${rateText(info.bitrate)}, so this aims for about ${rateText(aim)}.` : `Usually about ${rateText(rate)}, less for calm videos. The original is ${rateText(info.bitrate)}.`}</p>
    {/if}
    {#if s.mode !== 'copy'}
      <details><summary>More</summary><div class="more">
        <label class="field">Frames per second<select value={s.rate ?? 0} onchange={(e) => editor.setVideo({ rate: Number(e.currentTarget.value) || null })}><option value={0}>As the original ({Math.round(info.fps)})</option>{#each [60, 50, 30, 25, 24, 15, 10] as n}<option value={n}>At most {n}</option>{/each}</select></label>
        <label class="field">Sound<select value={s.soundRate ?? 0} onchange={(e) => editor.setVideo({ soundRate: Number(e.currentTarget.value) || null })}><option value={0}>To suit the quality</option>{#each [48, 64, 96, 128, 192, 256] as k}<option value={k * 1000}>{k} kbps</option>{/each}</select></label>
      </div></details>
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
  <label class="field">Direction<select value={clip.direction} onchange={(e) => setAll({ direction: e.currentTarget.value as Clip['direction'] })}><option value="forwards">Forwards</option><option value="backwards">Backwards</option><option value="both">Forwards, then backwards</option></select></label>
  <Slider label="Times it plays" value={clip.times} min={1} max={20} onchange={(times) => setAll({ times })} />
  <fieldset class="holds"><legend>Freeze a frame</legend>
    <label class="field">Seconds<input type="number" min="0.1" max="60" step="any" value={still} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.1 && v <= 60) still = v; else e.currentTarget.value = String(still); }}></label>
    <button onclick={() => setClip({ holds: [...clip.holds.filter((h) => Math.abs(h.at - item.time) > 0.01), { at: item.time, seconds: still }].sort((a, b) => a.at - b.at) })}>Freeze at {timeText(item.time)}</button>
    {#each clip.holds as h}<p>{timeText(h.at)} stays for {h.seconds} s <button onclick={() => setClip({ holds: clip.holds.filter((o) => o !== h) })} aria-label="Remove the freeze at {timeText(h.at)}">×</button></p>{/each}
  </fieldset>
  <p>{timeText(kept)} becomes {timeText(length)}</p>
  <p class="soft">{info.sound && !clip.mute ? 'Voices and music keep their pitch. ' : ''}Play the video to try it.{clip.direction === 'forwards' ? '' : ' Backwards, the preview is silent and can stutter. The saved video has sound and is smooth.'}{clip.speed < 60 ? ' Slowed down this much, movement can look uneven.' : ''}</p>


{:else if editor.tool === 'fade'}
  <Slider label="Fade in" value={clip.fadeIn} min={0} max={half} step={0.1} unit="s" onchange={(fadeIn) => setAll({ fadeIn })} />
  <Slider label="Fade out" value={clip.fadeOut} min={0} max={half} step={0.1} unit="s" onchange={(fadeOut) => setAll({ fadeOut })} />
  <p class="soft">The picture comes out of black and goes back into it, and the sound does the same. Play the video to see it.</p>
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .setups legend { grid-column: 1 / -1; }
  input[type='text'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  .pair > .field { gap: 6px; align-content: start; }
  .holds { display: grid; grid-template-columns: 5.5em 1fr; gap: 8px; align-items: end; } .holds legend { grid-column: 1 / -1; } .holds p { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; font-variant-numeric: tabular-nums; } .holds p button { padding: 0 9px; }
  summary { cursor: pointer; } .more { display: grid; gap: 14px; padding-top: 12px; }
  p { margin: 0; }
</style>
