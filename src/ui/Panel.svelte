<script lang="ts">
  import { keepsAnimation } from '../engine/source';
  import { listOf } from '../lib/animation';
  import { defaultDoc, defaultSettings, goodQuality, sameAsked, setups, type Stamp, type Doc, type Effects, type HideBox, type Settings, } from '../lib/doc';
  import { formatName, sameFormat, type Output } from '../lib/files';
  import { takesDetails, writes } from '../lib/exif';
  import { effectiveCrop, flip, roundCrop, setAngle, turnLeft, turnRight, type Edits, type Resize } from '../lib/geometry';
  import { layout } from '../lib/layout';
  import { beside } from '../lib/places';
  import AdjustOptions from './AdjustOptions.svelte';
  import AreaNote from './AreaNote.svelte';
  import AreaTool from './AreaTool.svelte';
  import BlurOptions from './BlurOptions.svelte';
  import WarpOptions from './WarpOptions.svelte';
  import RetouchOptions from './RetouchOptions.svelte';
  import TextOptions from './TextOptions.svelte';
  import LooksOptions from './LooksOptions.svelte';
  import TransparencyOptions from './TransparencyOptions.svelte';
  import { readPicture } from './picture';
  import FrameOptions from './FrameOptions.svelte';
  import CropOptions from './CropOptions.svelte';
  import ColorField from './ColorField.svelte';
  import CurveEditor from './CurveEditor.svelte';
  import Draw from './Draw.svelte';
  import SaveFrames from './SaveFrames.svelte';
  import Steady from './Steady.svelte';
  import Music from './Music.svelte';
  import Subtitles from './Subtitles.svelte';
  import Parts from './Parts.svelte';
  import Details from './Details.svelte';
  import Metadata from './Metadata.svelte';
  import Recipes from './Recipes.svelte';
  import Frames from './Frames.svelte';
  import IconOptions from './IconOptions.svelte';
  import Upscale from './Upscale.svelte';
  import VideoPanel from './VideoPanel.svelte';
  import Split from './Split.svelte';
  import Slider from './Slider.svelte';
  import TimeSpan from './TimeSpan.svelte';
  import { editor, outputOf, type Item } from './store.svelte';

  let { item, active = $bindable(), ratio = $bindable() }: { item: Item; active: number; ratio: number | null } = $props();
  const doc = $derived(editor.view(item)), s = $derived(editor.settings), thing = $derived(item.video ? 'video' : 'image');
  const to = $derived(outputOf(item, s));
  /** With nothing open, what the file is is not known, so only a chosen JPG counts as one. */
  const jpeg = $derived(item.blank ? s.format === 'jpeg' : to === 'jpeg');

  const part = <K extends keyof Doc>(name: K, change: Partial<Doc[K]>) =>
    editor.edit(`${name}-${Object.keys(change)}`, (d) => ({ ...d, [name]: { ...(d[name] as object), ...change } }));
  const shape = (label: string, change: (e: Edits, i: Item) => Edits) => editor.edit(label, (d, i) => ({ ...d, shape: change(d.shape, i) }));

  // Straightening starts from the crop as it was when the drag began.
  const bases = new Map<string, Edits>();
  function tilt(angle: number) {
    shape('angle', (e, i) => {
      if (!bases.has(i.id)) bases.set(i.id, e);
      return setAngle(e, bases.get(i.id)!, angle, i.w, i.h);
    });
  }

  const crop = $derived(roundCrop(effectiveCrop(doc.shape, item.w, item.h), doc.shape.angle !== 0));

  const box = $derived(doc.hide.find((h) => h.id === active) ?? doc.hide.at(-1));
  const editBox = (change: Partial<HideBox>) => { const id = box!.id; editor.edit(`hide-${id}-${Object.keys(change)}`, (d) => ({ ...d, hide: d.hide.map((h) => (h.id === id ? { ...h, ...change } : h)) })); };
  const stamp = $derived(doc.stamps.find((p) => p.id === active) ?? doc.stamps.at(-1));
  const editStamp = (change: Partial<Stamp>) => { const id = stamp!.id; editor.edit(`stamp-${id}-${Object.keys(change)}`, (d) => ({ ...d, stamps: d.stamps.map((p) => (p.id === id ? { ...p, ...change } : p)) })); };
  let pictureNote = $state('');
  /** Just switched on by hand, so the next click on the image picks the color. */
  let asking = $state(false);
  $effect(() => {
    if (editor.tool !== 'picture' || item.blank) return;
    editor.dropped = (file) => void addPicture(file);
    return () => { editor.dropped = null; };
  });
  async function addPicture(file: File | undefined) {
    if (!file) return;
    pictureNote = '';
    try {
      const id = Date.now(), picture = await readPicture(file);
      active = id;
      editor.edit(`stamp-${id}`, (d) => ({ ...d, stamps: [...d.stamps, { id, name: file.name, picture, ...beside(d.stamps, 0.5, 0.5), size: 25, opacity: 100, angle: 0, repeat: false }] }));
    } catch { pictureNote = `${file.name} could not be opened.`; }
  }
  const before = $derived({ w: crop.w * doc.upscale.scale, h: crop.h * doc.upscale.scale });
  // With nothing open there is no size to start from, so common ones stand in.
  const from = $derived(item.blank ? { w: 1920, h: 1080 } : before);
  const resizeStart: Record<Resize['mode'], () => number> = { none: () => 0, percent: () => 50, longest: () => (item.blank ? 2000 : Math.min(2000, Math.max(before.w, before.h))), width: () => from.w, height: () => from.h, exact: () => from.w, megapixels: () => Math.round(Math.min(2, (before.w * before.h) / 1e6) * 100) / 100 || 0.01 };
  const sized = $derived(layout(doc, item.w, item.h)), result = $derived(sized.picture);
  /** The smallest size of a shape that holds a picture without shrinking it. */
  const around = (p: { w: number; h: number }, shape: number) => { const h = Math.max(p.h, p.w / shape), even = (v: number) => Math.min(16000, Math.round(v / 2) * 2); return { w: even(h * shape), h: even(h) }; };
  const whole = (v: number, was: number | undefined) => (v >= 1 && v <= 16000 ? Math.round(v) : was ?? 1);
  const fit = $derived(doc.resize.fit ?? 'cover');
  const format = (v: string) => editor.set({ format: v as Settings['format'], quality: goodQuality(v as Settings['format']) });
  const setup = $derived(setups.find((p) => p.format === s.format && p.quality === s.quality && s.mode === 'quality' && !s.lossless));
  const done = $derived(!!item.output && !!item.current && sameAsked(item.output, s, !!item.video));
  const moving = $derived(!item.video && listOf(doc.animation.frames, item.frames).length > 1);
  const verb = $derived(to === item.format ? 'Compress' : `Convert to ${formatName[to]}`);
</script>

{#if !item.video && doc.area && ['adjust', 'curves', 'looks', 'effects', 'recolor', 'motion', 'denoise'].includes(editor.tool)}<AreaNote />{/if}

{#if (item.video && editor.tool === 'compress') || editor.tool === 'trim' || editor.tool === 'sound' || editor.tool === 'speed' || editor.tool === 'fade'}
  <VideoPanel {item} />

{:else if editor.tool === 'snapshot'}
  <SaveFrames {item} />

{:else if editor.tool === 'steady'}
  <Steady {item} />

{:else if editor.tool === 'music'}
  <Music {item} />

{:else if editor.tool === 'subtitles'}
  <Subtitles {item} />

{:else if editor.tool === 'parts'}
  <Parts {item} />

{:else if editor.tool === 'compress'}
  <fieldset class="setups"><legend>Setup</legend>
    {#each setups as p}<button aria-pressed={setup === p} onclick={() => editor.set({ format: p.format, quality: p.quality, mode: 'quality', lossless: false })}>{p.name}</button>{/each}
  </fieldset>
  <p class="soft">{setup ? setup.note : 'Your own settings.'}</p>
  <label class="field">Format
    <select value={s.format} onchange={(e) => format(e.currentTarget.value)}>
      <option value="same">Same as original{item.blank ? '' : ` (${formatName[sameFormat(item.format)]})`}</option>
      <option value="jpeg">JPG</option><option value="png">{moving ? 'PNG (animated, APNG)' : 'PNG'}</option><option value="webp">{moving ? 'WebP (animated)' : 'WebP'}</option><option value="avif">AVIF (smallest, slowest)</option><option value="jxl">JPEG XL (few apps open it)</option><option value="tiff">TIFF (exact, large)</option><option value="gif">GIF</option><option value="bmp">BMP</option><option value="ico">ICO (website icon)</option>
    </select>
  </label>
  {#if to === 'bmp'}<p class="soft">BMP files are not compressed, so they are large.</p>
  {:else if to === 'tiff'}<p class="soft">TIFF keeps every pixel exactly, packed without loss. Good for printing and editing again, but large.</p>
  {:else if to === 'ico'}<IconOptions {item} />
  {:else}
  <fieldset>
    <legend>Aim for</legend>
    <label><input type="radio" name="mode" checked={s.mode === 'quality'} onchange={() => editor.set({ mode: 'quality' })}> A quality</label>
    <label><input type="radio" name="mode" checked={s.mode === 'size'} onchange={() => editor.set({ mode: 'size' })}> A file size</label>
  </fieldset>
  {#if s.mode === 'size'}
    <label class="field">Largest size in KB<input type="number" min="1" value={s.targetKB} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 1) editor.set({ targetKB: v }); else e.currentTarget.value = String(s.targetKB); }}></label>
    <label class="check"><input type="checkbox" checked={s.shrink} onchange={(e) => editor.set({ shrink: e.currentTarget.checked })}> Make the image smaller if quality would get poor</label>
  {:else}
    {#if to === 'png' || to === 'webp' || to === 'jxl'}
      <label class="check"><input type="checkbox" checked={s.lossless} onchange={(e) => editor.set({ lossless: e.currentTarget.checked })}> Keep every pixel exact (larger file)</label>
    {/if}
    {#if to === 'gif' || (to === 'png' && !s.lossless)}
      <Slider label="Colors" normal={defaultSettings.colors} value={s.colors} min={2} max={256} onchange={(colors) => editor.set({ colors })} />
      <p class="soft">Fewer colors make a smaller file. For photos, JPG or WebP is much smaller.</p>
    {:else if !((to === 'webp' || to === 'jxl') && s.lossless) && to !== 'png'}
      <Slider label="Quality" normal={goodQuality(s.format)} value={s.quality} min={1} max={100} onchange={(quality) => editor.set({ quality })} />
      <label class="check"><input type="checkbox" checked={s.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Never larger than the original</label>
    {/if}
  {/if}
  {/if}
  {#if moving && !keepsAnimation(to as Output)}<p>Only GIF, WebP and PNG keep the animation. This saves one frame.</p>
  {:else if moving}<label class="check"><input type="checkbox" checked={s.still ?? false} onchange={(e) => editor.set({ still: e.currentTarget.checked })}> Save only the chosen frame</label>{/if}
  {#if to === 'jxl'}<p class="soft">JPEG XL files are small and sharp, but many apps and some browsers can’t show them yet. This editor opens them anywhere.</p>{/if}
  {#if jpeg && (item.blank || item.format !== 'jpeg')}<p class="soft">JPG has no transparency, so clear areas turn white.</p>{/if}
  {#if item.format === 'raw'}<p class="soft">This is the image the camera stored inside the RAW file. The sensor data is not developed.</p>{/if}
  {#if !writes(doc.meta)}<p class="soft">Location and camera details are removed.</p>
  {:else if takesDetails(to)}<p class="soft">Metadata is removed, apart from what you chose under Metadata{doc.meta.location ? ', which includes the location' : ''}.</p>
  {:else}<p>{formatName[to]} can't hold metadata here, so all of it is removed. To keep some, choose JPG, PNG, WebP or TIFF.</p>{/if}
  <div class="apply">
  {#if done}<p class="soft made" role="status">{to === item.format ? 'Compressed' : 'Converted'}</p>
  {:else}<button class={['main', { wide: !item.output }]} onclick={() => editor.compress(false)} disabled={item.working}>{item.working ? 'Working…' : verb}</button>{/if}
  {#if item.output}<button onclick={() => editor.change(() => { item.output = null; })}>Undo compression</button>{/if}
  {#if editor.items.length > 1}<button class="wide" onclick={() => editor.compress(true)}>{verb.replace('Convert', 'Convert all')}{verb === 'Compress' ? ' all' : ''} ({editor.items.length} {editor.words})</button>{/if}
  </div>

{:else if editor.tool === 'split'}
  <Split {item} />

{:else if editor.tool === 'frames'}
  <Frames {item} />

{:else if editor.tool === 'picture'}
  <label class="file">Add a picture<input type="file" accept="image/*,.svg" onchange={(e) => { void addPicture(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }}></label>
  {#if pictureNote}<p role="alert">{pictureNote}</p>{/if}
  {#if stamp}
    <p class="soft">{stamp.name}</p>
    <Slider label="Size" normal={25} value={stamp.size} min={1} max={100} unit="%" onchange={(size) => editStamp({ size })} />
    <Slider label="Opacity" normal={100} value={stamp.opacity} min={5} max={100} unit="%" onchange={(opacity) => editStamp({ opacity })} />
    <Slider label="Angle" normal={0} value={stamp.angle} min={-180} max={180} unit="°" onchange={(angle) => editStamp({ angle })} />
    <label class="check"><input type="checkbox" checked={stamp.repeat} onchange={(e) => editStamp({ repeat: e.currentTarget.checked })}> Repeat across the {thing}</label>
    {#if !stamp.repeat}<p class="soft">Drag the picture to move it.</p>{/if}
    {#if item.video}<TimeSpan {item} value={stamp} name="This picture" onchange={editStamp} />{/if}
    <button onclick={() => { const { id } = stamp!; editor.edit('stamp-remove', (d) => ({ ...d, stamps: d.stamps.filter((p) => p.id !== id) })); }}>Remove this picture</button>
  {:else}<p>Put a logo, signature or sticker on the {thing}.</p>{/if}

{:else if editor.tool === 'details'}
  {#if item.blank}<p>Shows the size, type and main colors of the open {thing}.</p>{:else}<Details {item} />{/if}

{:else if editor.tool === 'recipes'}
  <Recipes {item} />

{:else if editor.tool === 'meta'}
  <Metadata {item} />

{:else if editor.tool === 'crop'}
  <CropOptions {item} {doc} bind:ratio />

{:else if editor.tool === 'rotate'}
  <div class="pair">
    <button onclick={() => shape('turn', (e, i) => turnLeft(e, i.w, i.h))}>Turn left</button>
    <button onclick={() => shape('turn', (e, i) => turnRight(e, i.w, i.h))}>Turn right</button>
    <button onclick={() => shape('flip', (e, i) => flip(e, 'h', i.w, i.h))}>Flip across</button>
    <button onclick={() => shape('flip', (e, i) => flip(e, 'v', i.w, i.h))}>Flip up and down</button>
  </div>
  <Slider label="Straighten" normal={0} value={doc.shape.angle} min={-45} max={45} step={0.1} unit="°" onchange={tilt} ondone={() => bases.clear()} />

{:else if editor.tool === 'resize'}
  <label class="field">Resize by
    <select value={doc.resize.mode} onchange={(e) => { const mode = e.currentTarget.value as Resize['mode']; part('resize', { mode, value: resizeStart[mode](), ...(mode === 'exact' && { height: from.h, fit: 'cover', fill: item.video ? '#000000' : '#ffffff' }) }); }}>
      <option value="none">Keep the size</option><option value="percent">Percent</option><option value="longest">Longest side, at most</option><option value="width">Width</option><option value="height">Height</option><option value="megapixels">Total size in MP</option><option value="exact">Exact width and height</option>
    </select>
  </label>
  {#if doc.resize.mode === 'percent'}
    <Slider label="Percent" normal={100} value={doc.resize.value} min={1} max={400} unit="%" onchange={(value) => part('resize', { value })} />
  {:else if doc.resize.mode === 'exact'}
    <div class="pair">
      <label class="field">Width<input type="number" min="1" max="16000" value={doc.resize.value} onchange={(e) => { const value = whole(e.currentTarget.valueAsNumber, doc.resize.value); part('resize', { value }); e.currentTarget.value = String(value); }}></label>
      <label class="field">Height<input type="number" min="1" max="16000" value={doc.resize.height} onchange={(e) => { const height = whole(e.currentTarget.valueAsNumber, doc.resize.height); part('resize', { height }); e.currentTarget.value = String(height); }}></label>
    </div>
    <fieldset class="choices"><legend>Shape</legend>
      {#each [['1:1', 1], ['9:16', 9 / 16], ['16:9', 16 / 9], ['4:5', 4 / 5], ['4:3', 4 / 3]] as const as [name, shape]}
        <button aria-pressed={Math.abs(doc.resize.value / (doc.resize.height ?? 1) - shape) < 0.005} onclick={() => { const s = around(item.blank ? { w: 1080, h: 1080 } : before, shape); part('resize', { value: s.w, height: s.h, fit: doc.resize.fit === 'stretch' ? 'contain' : fit }); }}>{name}</button>
      {/each}
    </fieldset>
    <label class="field">If the shape differs<select value={fit} onchange={(e) => part('resize', { fit: e.currentTarget.value as Resize['fit'] })}><option value="cover">Cut off the edges</option><option value="contain">Add space around it</option><option value="stretch">Stretch it</option></select></label>
    {#if fit === 'contain'}
      <label class="field">Fill the space with<select value={doc.resize.back ?? 'color'} onchange={(e) => part('resize', { back: e.currentTarget.value as Resize['back'] })}><option value="color">A color</option><option value="blur">A blurred copy</option></select></label>
      {#if doc.resize.back !== 'blur'}
      <ColorField label="Space color" value={doc.resize.fill ?? '#ffffff'} disabled={doc.resize.fill === null} onchange={(color) => part('resize', { fill: color })} />
      {#if !item.video}<label class="check"><input type="checkbox" checked={doc.resize.fill === null} onchange={(e) => part('resize', { fill: e.currentTarget.checked ? null : '#ffffff' })}> Transparent space</label>{/if}
      {#if doc.resize.fill === null && jpeg}<p class="soft">JPG has no transparency, so the space will be white.</p>{/if}
      {/if}
    {/if}
  {:else if doc.resize.mode === 'megapixels'}
    <label class="field">Megapixels<input type="number" min="0.01" max="100" step="any" value={doc.resize.value} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.01 && v <= 100) part('resize', { value: v }); else e.currentTarget.value = String(doc.resize.value); }}></label>
  {:else if doc.resize.mode !== 'none'}
    <label class="field">Pixels<input type="number" min="1" max="16000" value={doc.resize.value} onchange={(e) => { const v = Math.round(e.currentTarget.valueAsNumber); if (v >= 1 && v <= 16000) part('resize', { value: v }); else e.currentTarget.value = String(doc.resize.value); }}></label>
  {/if}
  {#if !item.video && doc.resize.mode !== 'none'}<label class="check"><input type="checkbox" checked={doc.resize.sharp ?? false} onchange={(e) => part('resize', { sharp: e.currentTarget.checked })}> Keep hard pixel edges (for pixel art)</label>{/if}
  {#if !item.blank}<p>{before.w} × {before.h} becomes {result.w} × {result.h} px</p>{/if}
  {#if !item.blank && (sized.inner.w > sized.crop.w * doc.upscale.scale || sized.inner.h > sized.crop.h * doc.upscale.scale)}<p class="soft">Enlarging here can't add detail, so the image will look softer.{item.video ? '' : ' The AI upscaler keeps it sharper.'}</p>{/if}

{:else if editor.tool === 'area'}
  <AreaTool {item} {doc} />

{:else if editor.tool === 'motion' || editor.tool === 'bokeh' || editor.tool === 'denoise'}
  <BlurOptions {item} {doc} />

{:else if editor.tool === 'perspective' || editor.tool === 'distort'}
  <WarpOptions {item} {doc} />

{:else if editor.tool === 'retouch'}
  <RetouchOptions {item} {doc} />

{:else if editor.tool === 'upscale'}
  <Upscale {item} />

{:else if editor.tool === 'frame'}
  <FrameOptions {doc} video={!!item.video} {jpeg} />

{:else if editor.tool === 'adjust'}
  <AdjustOptions {item} {doc} />

{:else if editor.tool === 'curves'}
  <CurveEditor curves={doc.curves} onchange={(change) => part('curves', change)} />

{:else if editor.tool === 'looks'}
  <LooksOptions {doc} />

{:else if editor.tool === 'effects'}
  {#each [['blur', 'Blur'], ['sharpen', 'Sharpen'], ['pixelate', 'Pixelate'], ['noise', 'Grain'], ['vignette', 'Dark edges'], ['glow', 'Glow']] as const as [key, name]}
    <Slider label={name} normal={0} value={doc.effects[key]} min={0} max={100} onchange={(v) => part('effects', { [key]: v } as Partial<Effects>)} />
  {/each}

{:else if editor.tool === 'transparency' || editor.tool === 'green'}
  <TransparencyOptions {doc} {jpeg} video={!!item.video} />

{:else if editor.tool === 'recolor'}
  <label class="check"><input type="checkbox" checked={doc.recolor.on} onchange={(e) => { asking = e.currentTarget.checked && !item.blank; part('recolor', { on: e.currentTarget.checked }); }}> Replace a color</label>
  {#if doc.recolor.on}
    <ColorField label="Color to replace" value={doc.recolor.from} ask={asking} source onchange={(from) => part('recolor', { from })} />
    <ColorField label="New color" value={doc.recolor.to} onchange={(to) => part('recolor', { to })} />
    <Slider label="Similar colors too" normal={defaultDoc.recolor.tolerance} value={doc.recolor.tolerance} min={0} max={60} unit="%" onchange={(tolerance) => part('recolor', { tolerance })} />
    <p class="soft">Lighter and darker shades of the color keep their differences.</p>
  {:else}<p class="soft">Swap one color of the image for another.</p>{/if}

{:else if editor.tool === 'hide'}
  <p>Drag on the {thing} to cover an area.</p>
  <fieldset><legend>Shape to draw</legend>
    {#each [['rect', 'Box'], ['oval', 'Oval'], ['free', 'Freehand']] as const as [value, name]}<button aria-pressed={editor.hiding === value} onclick={() => (editor.hiding = value)}>{name}</button>{/each}
  </fieldset>
  {#if box}
    <label class="field">Cover with
      <select value={box.style} onchange={(e) => editBox({ style: e.currentTarget.value as HideBox['style'] })}><option value="solid">Solid color</option><option value="pixelate">Pixels</option><option value="blur">Blur</option></select>
    </label>
    {#if box.style === 'solid'}
      <ColorField label="Color" value={box.color} onchange={(color) => editBox({ color })} />
    {:else}
      <Slider label="Strength" normal={50} value={box.strength} min={10} max={100} onchange={(strength) => editBox({ strength })} />
      <p class="soft">Text and numbers can sometimes be worked out from pixels or blur. Use a solid color for anything private.</p>
    {/if}
    {#if item.video}<TimeSpan {item} value={box} name="This area" onchange={editBox} />{/if}
    <button onclick={() => { const { id } = box!; editor.edit('hide-remove', (d) => ({ ...d, hide: d.hide.filter((h) => h.id !== id) })); }}>Remove this area</button>
  {/if}

{:else if editor.tool === 'draw'}
  <Draw {item} bind:active />

{:else if editor.tool === 'text'}
  <TextOptions {item} {doc} bind:active />
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .setups legend { grid-column: 1 / -1; }
  p { margin: 0; } .made { align-self: center; }
</style>
