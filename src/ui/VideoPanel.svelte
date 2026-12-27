<script lang="ts">
  import { cannotMake } from '../engine/can-make';
  import { keptParts, keptSeconds } from '../lib/parts';
  import { outputTime, resultSeconds } from '../lib/playlist';
  import { repaints, sameAsked } from '../lib/doc';
  import { fileSize } from '../lib/files';
  import { aimBelow, defaultVideoSettings, formatShare, readTime, timeText, soundRateFor, videoBitrate, videoSetups, type Clip } from '../lib/video';
  import { layout } from '../lib/layout';
  import { player } from './player.svelte';
  import Slider from './Slider.svelte';
  import { sounds } from './sounds.svelte';
  import { tabs } from './tabs.svelte';
  import { editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const s = $derived(editor.settings.video), info = $derived(item.video!.info), clip = $derived(editor.view(item).clip), range = $derived(player.range(item));
  /** GIF and WebP are a row of pictures without sound. */
  const moving = $derived(s.format === 'gif' || s.format === 'webp');
  const setup = $derived(videoSetups.find((p) => p.quality === s.quality && s.mode === 'quality' && !moving));
  const done = $derived(!!item.output && !!item.current && sameAsked(item.output, editor.settings, true));
  /** Nothing that would need the picture to be made again. */
  const plain = $derived.by(() => { const { doc } = item, c = doc.clip; return !repaints(doc) && !doc.music.length && c.speed === 100 && c.direction === 'forwards' && c.times === 1 && !c.holds.length && !c.fadeIn && !c.fadeOut && keptParts(c, info.duration).length === 1 && (c.fast || (c.start === 0 && c.end === null)); });
  const verb = $derived(s.format === 'gif' ? 'Make a GIF' : s.format === 'webp' ? 'Make a WebP' : s.mode === 'copy' ? 'Convert' : 'Compress'), out = $derived(layout(item.doc, item.w, item.h).out);
  const rate = $derived(videoBitrate(s.quality, out.w, out.h, info.fps) * (s.format === 'gif' || s.format === 'webp' ? 1 : formatShare[s.format])), aim = $derived(s.format === 'gif' || s.format === 'webp' ? rate : aimBelow(info.bitrate, info.codec, s.format, s.quality)), limited = $derived(editor.settings.neverLarger && rate > aim);
  /** Bits a second the sound will take. */
  const heard = $derived((clip.mute || !info.sound) && !editor.view(item).music.length ? 0 : s.soundRate ?? soundRateFor(s.quality, null));
  const setClip = (change: Partial<Clip>) => editor.edit(`clip-${Object.keys(change)}`, (d, i) => (i === item ? { ...d, clip: { ...d.clip, ...change } } : d));
  let wrong = $state('');
  function edge(name: 'start' | 'end', time: number | null) {
    if (time === null) return;
    wrong = name === 'start' && time >= range.end ? `The start has to be before the end, ${timeText(range.end)}.` : name === 'end' && time <= range.start ? `The end has to be after the start, ${timeText(range.start)}.` : '';
    if (wrong) return;
    if (name === 'start') setClip({ start: Math.max(0, time) });
    else setClip({ end: time >= info.duration ? null : time });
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
  let trying = $state(false), tryNote = $state(''), stopTry: AbortController | null = null;
  /** Compresses three seconds from where the video is, to see the quality and tell the size of the whole. */
  async function tryPart() {
    trying = true;
    tryNote = '';
    stopTry = new AbortController();
    const { signal } = stopTry, { doc } = item, { settings } = editor, c = doc.clip, long = (3 * c.speed) / 100, start = Math.max(range.start, Math.min(item.time, range.end - long));
    try {
      const part = { ...doc, clip: { ...c, start, end: Math.min(range.end, start + long), fast: false, direction: 'forwards' as const, times: 1, holds: [], fadeIn: 0, fadeOut: 0 } }, seconds = resultSeconds(part.clip, info.duration);
      const { blob } = await (await videoEngine()).convertVideo(item.original, part, info, settings, (p) => { item.progress = p; }, signal);
      item.setTrial({ url: URL.createObjectURL(blob), doc, settings: JSON.stringify(settings), from: outputTime(c, info.duration, start), seconds, size: blob.size, whole: (blob.size / seconds) * resultSeconds(c, info.duration) });
      player.pause();
      player.seek(start);
    } catch (e) { if (!signal.aborted) tryNote = (e as Error).message; } finally { trying = false; }
  }
  $effect(() => () => stopTry?.abort());
  const formats: [typeof s.format, string][] = [['av1', 'AV1 (smaller, slower)'], ['smallest', 'Smallest (AV1, very slow)'], ['webm', 'WebM (small, quicker)'], ['mp4', 'MP4 (plays everywhere)'], ['mov', 'MOV (for Apple apps)'], ['mkv', 'MKV'], ['gif', 'GIF (short clips, no sound)'], ['webp', 'Animated WebP (no sound)']];
  let missing = $state.raw<Set<string>>(new Set());
  $effect(() => { const { w, h } = out; let live = true; void cannotMake(w, h).then((m) => { if (live) missing = m; }); return () => { live = false; }; });
  /** Without an encoder, a video can still get another kind of file with its picture copied. */
  const lacks = (format: string) => s.mode !== 'copy' && missing.has(format);
  const firefox = /Firefox/.test(navigator.userAgent);
  let busy = $state(false), note = $state('');
</script>

{#if editor.tool === 'compress'}
  <fieldset class="setups"><legend>Setup</legend>
    {#each videoSetups as p}<button aria-pressed={setup === p} onclick={() => editor.setVideo({ mode: 'quality', quality: p.quality, ...(moving && { format: 'webm' }) })}>{p.name}</button>{/each}
  </fieldset>
  <p class="soft">{setup ? setup.note : 'Your own settings.'}</p>
  <label class="field">Format
    <select value={s.format} onchange={(e) => editor.setVideo({ format: e.currentTarget.value as typeof s.format })}>{#each formats as [value, name]}<option {value} disabled={lacks(value)}>{name}{lacks(value) ? ', not in this browser' : ''}</option>{/each}</select>
  </label>
  {#if lacks(s.format)}<p role="alert">This browser can't make this kind of video{lacks('webm') !== lacks('mp4') ? '. Choose another format' : ''}. Chrome, Edge and Safari usually can.</p>{/if}
  {#if s.format === 'av1'}<p class="soft">A smaller kind of WebM. Doesn't play on older Apple devices.</p>{/if}
  {#if s.format === 'smallest'}<p class="soft">The same kind of video as AV1, smaller still or clearer. Very slow: a minute of video can take many minutes, and it uses most of the computer and a lot of memory. Keep this tab open.</p>{/if}
  {#if s.format === 'webm'}<p class="soft">About 40% smaller than MP4. Doesn't play in QuickTime and some messaging apps.</p>
    {#if firefox}<p>Firefox makes WebM slowly, and often larger. Choose MP4 here, or use Edge, Chrome or Safari.</p>{/if}{/if}
  {#if moving}
    <label class="field">Width in pixels, at most<input type="number" min="16" max="2000" value={s.width} onchange={(e) => { const v = Math.round(e.currentTarget.valueAsNumber); if (v >= 16 && v <= 2000) editor.setVideo({ width: v }); else e.currentTarget.value = String(s.width); }}></label>
    <Slider label="Frames per second" normal={defaultVideoSettings.fps} value={s.fps} min={2} max={30} onchange={(fps) => editor.setVideo({ fps })} />
    {#if s.format === 'webp'}
      <Slider label="Quality" normal={defaultVideoSettings.quality} value={s.quality} min={1} max={100} onchange={(quality) => editor.setVideo({ quality })} />
      <p class="soft">Much smaller than a GIF, with all colors. It opens in browsers and most chat apps.</p>
    {/if}
    <details><summary>More</summary><div class="more">
      {#if s.format === 'gif'}
      <Slider label="Colors" normal={defaultVideoSettings.colors} value={s.colors} min={2} max={256} onchange={(colors) => editor.setVideo({ colors })} />
      <label class="check"><input type="checkbox" checked={s.dither} onchange={(e) => editor.setVideo({ dither: e.currentTarget.checked })}> Mix dots for smoother colors</label>
      {/if}
      <label class="field">Plays<select value={s.loops} onchange={(e) => editor.setVideo({ loops: Number(e.currentTarget.value) })}><option value={0}>Without end</option><option value={1}>Once</option><option value={2}>Twice</option><option value={3}>3 times</option><option value={5}>5 times</option><option value={10}>10 times</option></select></label>
      {#if s.format === 'gif'}<p class="soft">Fewer colors and no dots make a smaller file.</p>{/if}
    </div></details>
    {#if length > 15}<p>This is {timeText(length)} long, so the {s.format === 'gif' ? 'GIF' : 'WebP'} will be very large. Trim it first.</p>{/if}
  {:else}
    <fieldset>
      <legend>Aim for</legend>
      <label><input type="radio" name="mode" checked={s.mode === 'quality'} onchange={() => editor.setVideo({ mode: 'quality' })}> A quality</label>
      <label><input type="radio" name="mode" checked={s.mode === 'size'} onchange={() => editor.setVideo({ mode: 'size' })}> A file size</label>
      <label><input type="radio" name="mode" checked={s.mode === 'copy'} onchange={() => editor.setVideo({ mode: 'copy' })}> No loss, only a new file type</label>
    </fieldset>
    {#if s.mode === 'copy'}
      <p class="soft">{plain ? 'Quick, and nothing is lost. The file stays about as large.' : 'Your edits change the picture, so it has to be made again. Choose a quality instead.'}</p>
    {:else if s.mode === 'size'}
      <label class="field">Largest size in MB<input type="number" min="0.05" step="any" value={s.targetMB} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.05) editor.setVideo({ targetMB: v }); else e.currentTarget.value = String(s.targetMB); }}></label>
      <div class="targets">{#each [['Discord', 10], ['WhatsApp', 16], ['Email', 25]] as const as [name, mb]}<button aria-pressed={s.targetMB === mb} onclick={() => editor.setVideo({ targetMB: mb })}>{name}, {mb} MB</button>{/each}
        <button disabled={item.blank} onclick={() => editor.setVideo({ targetMB: Math.max(0.05, Math.round(item.size / 2e4) / 100) })}>Half the size</button></div>
      <label class="check"><input type="checkbox" checked={s.shrink} onchange={(e) => editor.setVideo({ shrink: e.currentTarget.checked })}> Make the picture smaller if quality would get poor</label>
      <p class="soft">It may take a few tries to land under this size.</p>
    {:else}
      <Slider label="Quality" normal={defaultVideoSettings.quality} value={s.quality} min={1} max={100} onchange={(quality) => editor.setVideo({ quality })} />
      {#if !item.blank}<p class="soft">{`Usually about ${fileSize(((Math.min(limited ? aim : rate, rate) + heard) * length) / 8)}, and less for a calm video. The original is ${fileSize(item.size)}.`}</p>{/if}
      {#if length > 6 && !item.working}
        {#if trying}<button onclick={() => stopTry?.abort()}>Stop trying, {Math.round(item.progress * 100)}%</button>
        {:else}<button onclick={tryPart} disabled={item.blank}>Try 3 seconds from here</button>{/if}
        {#if item.tried && !item.output}<p role="status">These {Math.round(item.tried.seconds)} seconds are {fileSize(item.tried.size)}, so the whole would be about {fileSize(item.tried.whole)}. Compare them in the picture.</p>{/if}
        {#if tryNote}<p role="alert">{tryNote}</p>{/if}
      {/if}
    {/if}
    {#if s.mode !== 'copy'}
      <details><summary>More</summary><div class="more">
        <label class="field">Frames per second<select value={s.rate ?? 0} onchange={(e) => editor.setVideo({ rate: Number(e.currentTarget.value) || null })}><option value={0}>As the original{item.blank ? '' : ` (${Math.round(info.fps)})`}</option>{#each [60, 50, 30, 25, 24, 15, 10] as n}<option value={n}>At most {n}</option>{/each}</select></label>
        {#if s.mode === 'quality'}<label class="check"><input type="checkbox" checked={editor.settings.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Always smaller than the original</label>{/if}
        <label class="field">Sound<select value={s.soundRate ?? 0} onchange={(e) => editor.setVideo({ soundRate: Number(e.currentTarget.value) || null })}><option value={0}>To suit the quality</option>{#each [48, 64, 96, 128, 192, 256] as k}<option value={k * 1000}>{k} kbps</option>{/each}</select></label>
      </div></details>
    {/if}
  {/if}
  {#if info.hdr}<p class="soft">This is an HDR video. The result has standard colors, which look right on every screen.</p>{/if}
  <p class="soft">Location and camera details are removed.</p>
  <div class="apply">
  {#if item.working}<button class="wide" onclick={() => editor.stop(item)}>Stop</button>
  {:else if done}<p class="soft made" role="status">{moving ? `${s.format === 'gif' ? 'GIF' : 'WebP'} made` : s.mode === 'copy' ? 'Converted' : 'Compressed'}</p>
  {:else}<button class={['main', { wide: !item.output }]} onclick={() => editor.compress(false)}>{verb}</button>{/if}
  {#if item.output && !item.working}<button onclick={() => editor.change(() => { item.output = null; })}>Undo compression</button>{/if}
  {#if editor.items.length > 1 && !item.working}<button class="wide" onclick={() => editor.compress(true)}>{verb} all ({editor.items.length} {editor.words})</button>{/if}
  </div>

{:else if editor.tool === 'trim'}
  <div class="pair">
    {#each [['start', 'Start', range.start], ['end', 'End', range.end]] as const as [name, label, value]}
      <div class="field"><label class="field">{label}<input type="text" inputmode="decimal" value={item.blank ? '' : timeText(value)} disabled={item.blank} onchange={(e) => { edge(name, readTime(e.currentTarget.value)); e.currentTarget.value = timeText(player.range(item)[name]); }}></label>
        <button disabled={item.blank} onclick={() => edge(name, item.time)}>{label} here</button></div>
    {/each}
  </div>
  {#if wrong}<p role="alert">{wrong}</p>{/if}
  {#if item.blank}<p class="soft">Start and end can be set once a video is open.</p>
  {:else}<p>{timeText(range.end - range.start)} will be kept.</p>
  <p class="soft keys">The keys I and O set the start and end here.</p>{/if}
  <label class="check"><input type="checkbox" checked={clip.fast} disabled={item.blank} onchange={(e) => setClip({ fast: e.currentTarget.checked })}> Fast, without losing quality</label>
  <p class="soft">{clip.fast ? 'Copies the video as it is. It can only cut at certain frames, so up to a few seconds more may be cut off at each end. Other edits and compressing turn this off.' : 'Cuts at exactly these times, and saves the video again in high quality.'}</p>

{:else if editor.tool === 'sound'}
  {#if info.sound}
    <label class="check"><input type="checkbox" checked={clip.mute} onchange={(e) => { setAll({ mute: e.currentTarget.checked }); }}> Remove the sound</label>
    {#if !clip.mute}<Slider label="Volume" normal={0} value={clip.volume} min={-30} max={20} step={0.5} unit="dB" onchange={(volume) => setAll({ volume })} />{/if}
    <p class="soft">On its own, this keeps the picture exactly as it is.{clip.volume > 0 ? ' Parts that were already loud can sound distorted.' : ''}</p>
    <button onclick={openSound} disabled={busy || !!editor.draft || item.blank}>{busy ? 'Opening…' : 'Open the sound in Audio'}</button>
    <p class="soft">There you can cut it, or save it as MP3. It keeps this video's cuts, speed and volume.</p>
    {#if note}<p role="alert">{note}</p>{/if}
  {:else}<p>This video has no sound.</p>{/if}

{:else if editor.tool === 'speed'}
  <Slider label="Speed" normal={100} value={clip.speed} min={25} max={400} step={5} unit="%" onchange={(speed) => setAll({ speed })} />
  <label class="field">Direction<select value={clip.direction} onchange={(e) => setAll({ direction: e.currentTarget.value as Clip['direction'] })}><option value="forwards">Forwards</option><option value="backwards">Backwards</option><option value="both">Forwards, then backwards</option></select></label>
  <Slider label="Times it plays" normal={1} value={clip.times} min={1} max={20} onchange={(times) => setAll({ times })} />
  <fieldset class="holds"><legend>Freeze a frame</legend>
    <label class="field">Seconds<input type="number" min="0.1" max="60" step="any" value={still} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.1 && v <= 60) still = v; else e.currentTarget.value = String(still); }}></label>
    <button disabled={item.blank} onclick={() => setClip({ holds: [...clip.holds.filter((h) => Math.abs(h.at - item.time) > 0.01), { at: item.time, seconds: still }].sort((a, b) => a.at - b.at) })}>Freeze at {item.blank ? 'the moment shown' : timeText(item.time)}</button>
    {#each clip.holds as h}<p>{timeText(h.at)} stays for {h.seconds} s <button onclick={() => setClip({ holds: clip.holds.filter((o) => o !== h) })} aria-label="Remove the freeze at {timeText(h.at)}" title="Remove">×</button></p>{/each}
  </fieldset>
  {#if !item.blank}<p>{timeText(kept)} becomes {timeText(length)}</p>{/if}
  <p class="soft">{info.sound && !clip.mute ? 'Voices and music keep their pitch. ' : ''}Play the video to try it.{clip.direction === 'forwards' ? '' : ' Backwards, the preview is silent and can stutter. The saved video has sound and is smooth.'}{clip.speed < 60 ? ' Slowed down this much, movement can look uneven.' : ''}</p>


{:else if editor.tool === 'fade'}
  <Slider label="Fade in" normal={0} value={clip.fadeIn} min={0} max={half} step={0.1} unit="s" onchange={(fadeIn) => setAll({ fadeIn })} />
  <Slider label="Fade out" normal={0} value={clip.fadeOut} min={0} max={half} step={0.1} unit="s" onchange={(fadeOut) => setAll({ fadeOut })} />
  <p class="soft">The picture comes out of black and goes back into it, and the sound does the same. Play the video to see it.</p>
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .setups legend { grid-column: 1 / -1; }
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  .pair > .field { gap: 6px; align-content: start; }
  .holds { display: grid; grid-template-columns: 5.5em 1fr; gap: 8px; align-items: end; } .holds legend { grid-column: 1 / -1; } .holds p { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; font-variant-numeric: tabular-nums; } .holds p button { padding: 0 9px; }
  .targets { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .targets button { padding-inline: 4px; }
  @media (pointer: coarse) { .keys { display: none; } }
  summary { cursor: pointer; } .more { display: grid; gap: 14px; padding-top: 12px; }
  p { margin: 0; } .made { align-self: center; }
</style>
