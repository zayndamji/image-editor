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
  let busy = $state(false), note = $state('');
</script>

{#if editor.tool === 'trim'}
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
    <button onclick={openSound} disabled={busy || item.blank}>{busy ? 'Opening…' : 'Open the sound in Audio'}</button>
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
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  .pair > .field { gap: 6px; align-content: start; }
  .holds { display: grid; grid-template-columns: 5.5em 1fr; gap: 8px; align-items: end; } .holds legend { grid-column: 1 / -1; } .holds p { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; font-variant-numeric: tabular-nums; } .holds p button { padding: 0 9px; }
  @media (pointer: coarse) { .keys { display: none; } }
  p { margin: 0; }
</style>
