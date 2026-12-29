<script lang="ts">
  import { cannotMake } from '../engine/can-make';
  import { keepsAnimation } from '../engine/source';
  import { listOf } from '../lib/animation';
  import { resolve } from '../lib/asked';
  import { setups, type Settings } from '../lib/doc';
  import { takesDetails, writes } from '../lib/exif';
  import { formatName, type Output } from '../lib/files';
  import { layout } from '../lib/layout';
  import { resultSeconds } from '../lib/playlist';
  import { defaultVideoSettings, timeText } from '../lib/video';
  import IconOptions from './IconOptions.svelte';
  import MakeRow from './MakeRow.svelte';
  import Slider from './Slider.svelte';
  import { editor, outputOf, savesAs, type Item } from './store.svelte';

  /** Turns a file into another kind and keeps its quality high. How small it gets is for Compress. */
  let { item }: { item: Item } = $props();
  const s = $derived(item.asks), v = $derived(s.video), video = $derived(item.video), doc = $derived(editor.live(item));
  const to = $derived(outputOf(item, s)), now = $derived(formatName[savesAs(item, doc, false)]);
  const frames = $derived(!video && listOf(doc.animation.frames, item.frames).length > 1);
  const note = $derived(setups.find((p) => p.format === s.format)?.note);

  type Kind = Settings['video']['format'];
  const kinds: [Kind, string][] = [['mp4', 'MP4 (plays everywhere)'], ['webm', 'WebM (smaller)'], ['av1', 'WebM, AV1 (smaller still, slower)'], ['smallest', 'WebM, smallest AV1 (very slow)'], ['mov', 'MOV (for Apple apps)'], ['mkv', 'MKV'], ['gif', 'GIF (short clips, no sound)'], ['webp', 'Animated WebP (no sound)']];
  const moving = $derived(!!video && !!s.convert && (v.format === 'gif' || v.format === 'webp')), copies = $derived(!!s.convert && copied(v.format));
  /** Whether the picture could go into this kind of file as it is, which needs no encoder. */
  function copied(format: Kind) { return !!video && !s.smaller && resolve({ ...s, convert: true, video: { ...v, format } }, item, doc).video.mode === 'copy'; }
  const length = $derived(video ? resultSeconds(doc.clip, video.info.duration) : 0), out = $derived(layout(item.doc, item.w, item.h).out);
  let missing = $state.raw<Set<string>>(new Set());
  $effect(() => { if (!item.video) return; const { w, h } = out; let live = true; void cannotMake(w, h).then((m) => { if (live) missing = m; }); return () => { live = false; }; });
  const lacks = (format: Kind) => missing.has(format) && !copied(format);
  const firefox = /Firefox/.test(navigator.userAgent);
  function pick(value: string) {
    if (value === 'same') editor.choose({ convert: false });
    // The very slow kind has no other purpose than a small file.
    else if (video) editor.choose({ convert: true, video: { ...v, format: value as Kind }, ...(value === 'smallest' && { smaller: true }) });
    else editor.choose({ convert: true, format: value as Output });
  }
</script>

<label class="field">Format
  <select value={s.convert ? (video ? v.format : s.format) : 'same'} onchange={(e) => pick(e.currentTarget.value)}>
    <option value="same">Same as original{item.blank ? '' : ` (${now})`}</option>
    {#if video}{#each kinds as [value, name]}<option {value} disabled={lacks(value)}>{name}{lacks(value) ? ', not in this browser' : ''}</option>{/each}
    {:else}<option value="jpeg">JPG</option><option value="png">{frames ? 'PNG (animated, APNG)' : 'PNG'}</option><option value="webp">{frames ? 'WebP (animated)' : 'WebP'}</option><option value="avif">AVIF (smallest, slowest)</option><option value="jxl">JPEG XL (few apps open it)</option><option value="tiff">TIFF (exact, large)</option><option value="gif">GIF</option><option value="bmp">BMP</option><option value="ico">ICO (website icon)</option>{/if}
  </select>
</label>
{#if !s.convert && video && !item.blank && now !== formatName[item.format]}<p class="soft">This {formatName[item.format]} is saved as an {now}, because your edits change the picture.</p>{/if}

{#if s.convert && video}
  {#if lacks(v.format)}<p role="alert">This browser can't make this kind of video{missing.has('webm') !== missing.has('mp4') ? '. Choose another format' : ''}. Chrome, Edge and Safari usually can.</p>{/if}
  {#if v.format === 'av1'}<p class="soft">Doesn't play on older Apple devices.</p>{/if}
  {#if v.format === 'smallest'}<p class="soft">Very slow: a minute of video can take many minutes, and it uses most of the computer and a lot of memory. Keep this tab open. Compress is on, and sets the quality.</p>{/if}
  {#if v.format === 'webm'}<p class="soft">Doesn't play in QuickTime and some messaging apps.</p>
    {#if firefox}<p>Firefox makes WebM slowly, and often larger. Choose MP4 here, or use Edge, Chrome or Safari.</p>{/if}{/if}
  {#if moving}
    <label class="field">Width in pixels, at most<input type="number" min="16" max="2000" value={v.width} onchange={(e) => { const n = Math.round(e.currentTarget.valueAsNumber); if (n >= 16 && n <= 2000) editor.setVideo({ width: n }); else e.currentTarget.value = String(v.width); }}></label>
    <Slider label="Frames per second" normal={defaultVideoSettings.fps} value={v.fps} min={2} max={30} onchange={(fps) => editor.setVideo({ fps })} />
    {#if v.format === 'webp'}
      <Slider label="Quality" normal={defaultVideoSettings.quality} value={v.quality} min={1} max={100} onchange={(quality) => editor.setVideo({ quality })} />
      <p class="soft">Much smaller than a GIF, with all colors. It opens in browsers and most chat apps.</p>
    {/if}
    <details><summary>More</summary><div class="more">
      {#if v.format === 'gif'}
      <Slider label="Colors" normal={defaultVideoSettings.colors} value={v.colors} min={2} max={256} onchange={(colors) => editor.setVideo({ colors })} />
      <label class="check"><input type="checkbox" checked={v.dither} onchange={(e) => editor.setVideo({ dither: e.currentTarget.checked })}> Mix dots for smoother colors</label>
      {/if}
      <label class="field">Plays<select value={v.loops} onchange={(e) => editor.setVideo({ loops: Number(e.currentTarget.value) })}><option value={0}>Without end</option><option value={1}>Once</option><option value={2}>Twice</option><option value={3}>3 times</option><option value={5}>5 times</option><option value={10}>10 times</option></select></label>
      {#if v.format === 'gif'}<p class="soft">Fewer colors and no dots make a smaller file.</p>{/if}
    </div></details>
    {#if length > 15}<p>This is {timeText(length)} long, so the {formatName[to]} will be very large. Trim it first.</p>{/if}
  {:else if !item.blank && !s.smaller}<p class="soft">{copies ? 'Quick, and nothing is lost: the picture is copied as it is.' : 'The picture is made again in high quality, which can take a while.'}</p>{/if}
  {#if video.info.hdr && !copies}<p class="soft">This is an HDR video. The result has standard colors, which look right on every screen.</p>{/if}
{:else if !video}
  {#if s.convert}
    {#if note}<p class="soft">{note}</p>{/if}
    {#if to === 'bmp'}<p class="soft">BMP files are not compressed, so they are large.</p>
    {:else if to === 'tiff'}<p class="soft">TIFF keeps every pixel exactly, packed without loss. Good for printing and editing again, but large.</p>
    {:else if to === 'jxl'}<p class="soft">JPEG XL files are small and sharp, but many apps and some browsers can’t show them yet. This editor opens them anywhere.</p>
    {:else if to === 'ico'}<IconOptions {item} />{/if}
    {#if !s.smaller && (to === 'webp' || to === 'jxl')}<label class="check"><input type="checkbox" checked={s.lossless} onchange={(e) => editor.set({ lossless: e.currentTarget.checked })}> Keep every pixel exact (larger file)</label>{/if}
    {#if to === 'jpeg' && item.format !== 'jpeg'}<p class="soft">JPG has no transparency, so clear areas turn white.</p>{/if}
  {/if}
  {#if frames && !keepsAnimation(to as Output)}<p>Only GIF, WebP and PNG keep the animation. This saves one frame.</p>
  {:else if frames}<label class="check"><input type="checkbox" checked={!!s.convert && !!s.still} onchange={(e) => editor.choose({ convert: true, format: to as Output, still: e.currentTarget.checked })}> Save only the chosen frame</label>{/if}
  {#if item.format === 'raw'}<p class="soft">This is the image the camera stored inside the RAW file. The sensor data is not developed.</p>{/if}
{/if}
{#if video || !writes(doc.meta)}<p class="soft">Location and camera details are removed.</p>
{:else if takesDetails(to as Output)}<p class="soft">Metadata is removed, apart from what you chose under Metadata{doc.meta.location ? ', which includes the location' : ''}.</p>
{:else}<p>{formatName[to]} can't hold metadata here, so all of it is removed. To keep some, choose JPG, PNG, WebP or TIFF.</p>{/if}
<p class="soft">{s.smaller ? 'Compress is on too, and sets the quality.' : 'Quality stays high. For a small file, use Compress too.'}</p>
<MakeRow {item} tool="convert" />

<style>
  summary { cursor: pointer; } .more { display: grid; gap: 14px; padding-top: 12px; }
  p { margin: 0; }
</style>
