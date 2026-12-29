<script lang="ts">
  import { resolve } from '../lib/asked';
  import { defaultSettings, goodQuality, type Settings } from '../lib/doc';
  import { fileSize, formatName, type Output } from '../lib/files';
  import { layout } from '../lib/layout';
  import { outputTime, resultSeconds } from '../lib/playlist';
  import { aimBelow, defaultVideoSettings, formatShare, shareOfOriginal, soundRateFor, videoBitrate, videoSetups } from '../lib/video';
  import MakeRow from './MakeRow.svelte';
  import { player } from './player.svelte';
  import Slider from './Slider.svelte';
  import { editor, outputOf, videoEngine, type Item } from './store.svelte';

  /** Makes a file smaller and keeps its kind, or the kind chosen in Convert. */
  let { item }: { item: Item } = $props();
  const s = $derived(item.asks), v = $derived(s.video), video = $derived(item.video), doc = $derived(editor.live(item));
  const to = $derived(outputOf(item, s)), kind = $derived(item.blank && !s.convert ? '' : formatName[to]);
  const mode = $derived(!s.smaller ? 'off' : video ? (v.mode === 'size' ? 'size' : 'quality') : s.mode);
  /** Kinds of file that have no quality to lower. */
  const fixed = $derived(!item.blank && ['bmp', 'tiff', 'ico'].includes(to)), moving = $derived(!!video && (to === 'gif' || to === 'webp'));
  function choose(next: 'off' | 'quality' | 'size') {
    if (next === 'off') editor.choose({ smaller: false });
    else editor.choose({ smaller: true, ...(video ? { video: { ...v, mode: next } } : { mode: next }) });
  }
  /** A kind of file that is usually much smaller, offered when the present one is not it. */
  const better = $derived(item.blank || moving || s.convert ? null : video ? (to === 'webm' ? null : ['WebM', 'usually smaller than MP4 at the same quality', { video: { ...v, format: 'webm' } }] as const) : to === 'avif' || to === 'gif' ? null : ['AVIF', 'the smallest for photos', { format: 'avif' }] as const);

  // Videos only
  const setup = $derived(videoSetups.find((p) => p.quality === v.quality)), out = $derived(layout(item.doc, item.w, item.h).out), clip = $derived(editor.view(item).clip);
  const length = $derived(video ? resultSeconds(clip, video.info.duration) : 0);
  /** Bits a second it will take. */
  const rate = $derived.by(() => {
    if (!video || moving) return 0;
    const { format } = resolve(s, item, item.doc).video, share = formatShare[format as keyof typeof formatShare], usual = videoBitrate(v.quality, out.w, out.h, video.info.fps) * share;
    // The most it may take. How much of that a video needs depends on how detailed it is.
    const most = to === 'webm' ? video.info.bitrate * shareOfOriginal(v.quality) : aimBelow(video.info.bitrate, video.info.codec, format as keyof typeof formatShare, v.quality);
    const heard = (clip.mute || !video.info.sound) && !editor.view(item).music.length ? 0 : v.soundRate ?? soundRateFor(v.quality, null);
    return s.neverLarger ? most : usual + heard;
  });
  let trying = $state(false), tryNote = $state(''), stopTry: AbortController | null = null;
  /** Compresses three seconds from where the video is, to see the quality and tell the size of the whole. */
  async function tryPart() {
    const { info } = item.video!, range = player.range(item);
    trying = true;
    tryNote = '';
    stopTry = new AbortController();
    const { signal } = stopTry, { doc } = item, { settings } = item, c = doc.clip, long = (3 * c.speed) / 100, start = Math.max(range.start, Math.min(item.time, range.end - long));
    try {
      const part = { ...doc, clip: { ...c, start, end: Math.min(range.end, start + long), fast: false, direction: 'forwards' as const, times: 1, holds: [], fadeIn: 0, fadeOut: 0 } }, seconds = resultSeconds(part.clip, info.duration);
      const { blob } = await (await videoEngine()).convertVideo(item.original, part, info, resolve(settings, item, part), (p) => { item.progress = p; }, signal);
      item.setTrial({ url: URL.createObjectURL(blob), doc, settings: JSON.stringify(settings), from: outputTime(c, info.duration, start), seconds, size: blob.size, whole: (blob.size / seconds) * resultSeconds(c, info.duration) });
      player.pause();
      player.seek(start);
    } catch (e) { if (!signal.aborted) tryNote = (e as Error).message; } finally { trying = false; }
  }
  $effect(() => () => stopTry?.abort());
  const number = (e: Event & { currentTarget: HTMLInputElement }, least: number, now: number, done: (n: number) => void) => { const n = e.currentTarget.valueAsNumber; if (n >= least) done(n); else e.currentTarget.value = String(now); };
</script>

{#if fixed}
  <p>{kind} files can't be made smaller without changing the picture's size. Convert it, or use Resize.</p>
{:else if moving}
  <p>The size of a {kind} depends on its width, frames and colors, which are under Convert.</p>
{:else}
  <fieldset class="keep"><legend>File size</legend>
    <label><input type="radio" name="size" checked={mode === 'off'} onchange={() => choose('off')}> Leave as it is</label>
    <label><input type="radio" name="size" checked={mode === 'quality'} onchange={() => choose('quality')}> Smaller, by quality</label>
    <label><input type="radio" name="size" checked={mode === 'size'} onchange={() => choose('size')}> Under a file size</label>
  </fieldset>
  {#if mode === 'off'}<p class="soft">Your edits are saved in high quality.</p>{/if}

  {#if mode === 'quality' && video}
    <div class="setups" role="group" aria-label="Ready-made qualities">{#each videoSetups as p}<button aria-pressed={setup === p} onclick={() => editor.setVideo({ quality: p.quality })}>{p.name}</button>{/each}</div>
    {#if setup}<p class="soft">{setup.note}</p>{/if}
    <Slider label="Quality" normal={defaultVideoSettings.quality} value={v.quality} min={1} max={100} onchange={(quality) => editor.setVideo({ quality })} />
    {#if !item.blank}<p class="soft">{`${s.neverLarger ? 'At most' : 'Usually'} about ${fileSize((rate * length) / 8)}, and less for a calm video. The original is ${fileSize(item.size)}.`}</p>{/if}
    {#if length > 6 && !item.working}
      {#if trying}<button onclick={() => stopTry?.abort()}>Stop trying, {Math.round(item.progress * 100)}%</button>
      {:else}<button onclick={tryPart} disabled={item.blank}>Try 3 seconds from here</button>{/if}
      {#if item.tried && !item.current}<p role="status">These {Math.round(item.tried.seconds)} seconds are {fileSize(item.tried.size)}, so the whole would be about {fileSize(item.tried.whole)}. Compare them in the picture.</p>{/if}
      {#if tryNote}<p role="alert">{tryNote}</p>{/if}
    {/if}
  {:else if mode === 'size' && video}
    <label class="field">Largest size in MB<input type="number" min="0.05" step="any" value={v.targetMB} onchange={(e) => number(e, 0.05, v.targetMB, (targetMB) => editor.setVideo({ targetMB }))}></label>
    <div class="targets">{#each [['Discord', 10], ['WhatsApp', 16], ['Email', 25]] as const as [name, mb]}<button aria-pressed={v.targetMB === mb} onclick={() => editor.setVideo({ targetMB: mb })}>{name}, {mb} MB</button>{/each}
      <button disabled={item.blank} onclick={() => editor.setVideo({ targetMB: Math.max(0.05, Math.round(item.size / 2e4) / 100) })}>Half the size</button></div>
    <label class="check"><input type="checkbox" checked={v.shrink} onchange={(e) => editor.setVideo({ shrink: e.currentTarget.checked })}> Make the picture smaller if quality would get poor</label>
    <p class="soft">It may take a few tries to land under this size.</p>
  {:else if mode === 'size'}
    <label class="field">Largest size in KB<input type="number" min="1" value={s.targetKB} onchange={(e) => number(e, 1, s.targetKB, (targetKB) => editor.set({ targetKB }))}></label>
    <label class="check"><input type="checkbox" checked={s.shrink} onchange={(e) => editor.set({ shrink: e.currentTarget.checked })}> Make the image smaller if quality would get poor</label>
  {:else if mode === 'quality'}
    {#if to === 'png' || to === 'webp' || to === 'jxl'}
      <label class="check"><input type="checkbox" checked={s.lossless} onchange={(e) => editor.set({ lossless: e.currentTarget.checked })}> Keep every pixel exact (larger file)</label>
    {/if}
    {#if to === 'gif' || (to === 'png' && !s.lossless)}
      <Slider label="Colors" normal={defaultSettings.colors} value={s.colors} min={2} max={256} onchange={(colors) => editor.set({ colors })} />
      <p class="soft">Fewer colors make a smaller file.</p>
    {:else if !s.lossless && to !== 'png'}
      <Slider label="Quality" normal={goodQuality(to as Settings['format'])} value={s.quality} min={1} max={100} onchange={(quality) => editor.set({ quality })} />
      <label class="check"><input type="checkbox" checked={s.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Never larger than the original</label>
    {/if}
  {/if}
  {#if mode !== 'off' && video}
    <details><summary>More</summary><div class="more">
      <label class="field">Frames per second<select value={v.rate ?? 0} onchange={(e) => editor.setVideo({ rate: Number(e.currentTarget.value) || null })}><option value={0}>As the original{item.blank ? '' : ` (${Math.round(video.info.fps)})`}</option>{#each [60, 50, 30, 25, 24, 15, 10] as n}<option value={n}>At most {n}</option>{/each}</select></label>
      {#if mode === 'quality'}<label class="check"><input type="checkbox" checked={s.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Always smaller than the original</label>{/if}
      <label class="field">Sound<select value={v.soundRate ?? 0} onchange={(e) => editor.setVideo({ soundRate: Number(e.currentTarget.value) || null })}><option value={0}>To suit the quality</option>{#each [48, 64, 96, 128, 192, 256] as k}<option value={k * 1000}>{k} kbps</option>{/each}</select></label>
    </div></details>
  {/if}
  {#if mode !== 'off' && kind}<p class="soft">The format stays {kind}.{#if better}{' '}{better[0]} is {better[1]}.{/if}</p>{/if}
{/if}
{#if (mode !== 'off' || fixed) && better}<button onclick={() => editor.choose({ convert: true, ...better[2] })}>Convert to {better[0]} too</button>{/if}
{#if item.format === 'raw'}<p class="soft">This is the image the camera stored inside the RAW file. The sensor data is not developed.</p>{/if}
<MakeRow {item} tool="compress" />

<style>
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
  .targets { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .targets button { padding-inline: 4px; }
  summary { cursor: pointer; } .more { display: grid; gap: 14px; padding-top: 12px; }
  p { margin: 0; }
</style>
