<script lang="ts">
  import { goodQuality, Picture, setups, type Stamp, type Adjust, type Doc, type Effects, type Frame, type HideBox, type Look, type Settings, type TextItem, type Transparency } from '../lib/doc';
  import { formatName, sameFormat } from '../lib/files';
  import { effectiveCrop, fitRatio, flip, limitCrop, orientedSize, roundCrop, setAngle, turnLeft, turnRight, type Edits, type Resize } from '../lib/geometry';
  import { layout } from '../lib/layout';
  import { cropAll } from './crop';
  import ColorField from './ColorField.svelte';
  import CurveEditor from './CurveEditor.svelte';
  import Draw from './Draw.svelte';
  import SaveFrames from './SaveFrames.svelte';
  import Steady from './Steady.svelte';
  import Music from './Music.svelte';
  import Subtitles from './Subtitles.svelte';
  import Parts from './Parts.svelte';
  import Details from './Details.svelte';
  import Frames from './Frames.svelte';
  import Upscale from './Upscale.svelte';
  import VideoPanel from './VideoPanel.svelte';
  import Split from './Split.svelte';
  import Slider from './Slider.svelte';
  import TimeSpan from './TimeSpan.svelte';
  import { editor, outputOf, type Item } from './store.svelte';

  let { item, active = $bindable(), ratio = $bindable() }: { item: Item; active: number; ratio: number | null } = $props();
  const doc = $derived(editor.view(item)), s = $derived(editor.settings), thing = $derived(item.video ? 'video' : 'image');
  const to = $derived(outputOf(item, s));

  const part = <K extends keyof Doc>(name: K, change: Partial<Doc[K]>) =>
    editor.edit(`${name}-${Object.keys(change)}`, (d) => ({ ...d, [name]: { ...d[name], ...change } }));
  const shape = (label: string, change: (e: Edits, i: Item) => Edits) => editor.edit(label, (d, i) => ({ ...d, shape: change(d.shape, i) }));

  // Straightening starts from the crop as it was when the drag began.
  const bases = new Map<string, Edits>();
  function tilt(angle: number) {
    shape('angle', (e, i) => {
      if (!bases.has(i.id)) bases.set(i.id, e);
      return setAngle(e, bases.get(i.id)!, angle, i.w, i.h);
    });
  }

  const full = $derived(orientedSize(item.w, item.h, doc.shape.turns));
  const crop = $derived(roundCrop(effectiveCrop(doc.shape, item.w, item.h), doc.shape.angle !== 0));
  const ratios = $derived<[string, number | null][]>([['Free', null], ['Original', full.w / full.h], ['1:1', 1], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9], ['3:4', 3 / 4], ['2:3', 2 / 3], ['9:16', 9 / 16], ['4:5', 4 / 5]]);
  let ratioName = $state('Free');
  function pickRatio(name: string, value: number | null) {
    ratioName = name;
    ratio = value;
    if (value) cropAll(item, fitRatio(value, full.w, full.h, doc.shape.angle), value);
  }
  function cropField(key: 'x' | 'y' | 'w' | 'h', v: number) {
    if (!Number.isFinite(v)) return;
    const next = { ...crop, [key]: Math.max(key === 'w' || key === 'h' ? 1 : 0, Math.round(v)) };
    if (ratio && key === 'w') next.h = next.w / ratio;
    if (ratio && key === 'h') next.w = next.h * ratio;
    next.x = Math.min(next.x, Math.max(0, full.w - next.w));
    next.y = Math.min(next.y, Math.max(0, full.h - next.h));
    cropAll(item, limitCrop({ ...crop, w: Math.min(crop.w, next.w), h: Math.min(crop.h, next.h) }, next, full.w, full.h, doc.shape.angle, !ratio), ratio);
  }

  const f = $derived(doc.frame), t = $derived(doc.transparency);
  const setFrame = (c: Partial<Frame>) => part('frame', c);
  const setClear = (c: Partial<Transparency>) => part('transparency', c);
  const looks: [Look, string][] = [['none', 'None'], ['grayscale', 'Grayscale'], ['sepia', 'Sepia'], ['invert', 'Invert'], ['threshold', 'Black and white'], ['dither', 'Dithered'], ['posterize', 'Fewer colors']];
  const box = $derived(doc.hide.find((h) => h.id === active) ?? doc.hide.at(-1));
  const editBox = (change: Partial<HideBox>) => { const id = box!.id; editor.edit(`hide-${id}-${Object.keys(change)}`, (d) => ({ ...d, hide: d.hide.map((h) => (h.id === id ? { ...h, ...change } : h)) })); };
  const label = $derived(doc.text.find((t) => t.id === active) ?? doc.text.at(-1));
  const editText = (change: Partial<TextItem>) => { const id = label!.id; editor.edit(`text-${id}-${Object.keys(change)}`, (d) => ({ ...d, text: d.text.map((t) => (t.id === id ? { ...t, ...change } : t)) })); };
  const fonts = [['system-ui, sans-serif', 'System'], ['Arial, Helvetica, sans-serif', 'Arial'], ['Georgia, serif', 'Georgia'], ['"Times New Roman", Times, serif', 'Times'], ['"Courier New", monospace', 'Courier'], ['Impact, "Arial Black", sans-serif', 'Impact']];
  function addText(kind: 'plain' | 'watermark' | 'caption') {
    const id = Date.now(), base: TextItem = { id, text: 'Your text', x: 0.5, y: 0.5, size: 10, color: '#ffffff', opacity: 100, angle: 0, font: fonts[0][0], bold: true, outline: false, repeat: false };
    const next = kind === 'watermark' ? { ...base, text: '© Your name', size: 5, opacity: 35, angle: -30, repeat: true }
      : kind === 'caption' ? { ...base, text: 'TOP TEXT', y: doc.text.some((t) => t.y < 0.3) ? 0.9 : 0.1, font: fonts[5][0], bold: false, outline: true } : base;
    active = id;
    editor.edit(`text-${id}`, (d) => ({ ...d, text: [...d.text, next] }));
  }
  const stamp = $derived(doc.stamps.find((p) => p.id === active) ?? doc.stamps.at(-1));
  const editStamp = (change: Partial<Stamp>) => { const id = stamp!.id; editor.edit(`stamp-${id}-${Object.keys(change)}`, (d) => ({ ...d, stamps: d.stamps.map((p) => (p.id === id ? { ...p, ...change } : p)) })); };
  let pictureNote = $state('');
  async function addPicture(file: File | undefined) {
    if (!file) return;
    pictureNote = '';
    try {
      const url = URL.createObjectURL(file), img = new Image(); // an <img> also reads SVG
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const id = Date.now(), picture = new Picture(crypto.randomUUID(), c.width, c.height, ctx.getImageData(0, 0, c.width, c.height).data as Uint8ClampedArray<ArrayBuffer>);
      active = id;
      editor.edit(`stamp-${id}`, (d) => ({ ...d, stamps: [...d.stamps, { id, name: file.name, picture, x: 0.5, y: 0.5, size: 25, opacity: 100, angle: 0, repeat: false }] }));
    } catch { pictureNote = `${file.name} could not be opened.`; }
  }
  const before = $derived({ w: crop.w * doc.upscale.scale, h: crop.h * doc.upscale.scale });
  const resizeStart: Record<Resize['mode'], () => number> = { none: () => 0, percent: () => 50, longest: () => Math.min(2000, Math.max(before.w, before.h)), width: () => before.w, height: () => before.h, exact: () => before.w };
  const sized = $derived(layout(doc, item.w, item.h)), result = $derived(sized.picture);
  /** The smallest size of a shape that holds a picture without shrinking it. */
  const around = (p: { w: number; h: number }, shape: number) => { const h = Math.max(p.h, p.w / shape), even = (v: number) => Math.min(16000, Math.round(v / 2) * 2); return { w: even(h * shape), h: even(h) }; };
  const whole = (v: number, was: number | undefined) => (v >= 1 && v <= 16000 ? Math.round(v) : was ?? 1);
  const fit = $derived(doc.resize.fit ?? 'cover');
  const format = (v: string) => editor.set({ format: v as Settings['format'], quality: goodQuality(v as Settings['format']) });
  const setup = $derived(setups.find((p) => p.format === s.format && p.quality === s.quality && s.mode === 'quality' && !s.lossless));
  const done = $derived(!!item.output && !!item.current && JSON.stringify(item.output) === JSON.stringify(s));
  const verb = $derived(to === item.format ? 'Compress' : `Convert to ${formatName[to]}`);
</script>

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
      <option value="same">Same as original ({formatName[sameFormat(item.format)]})</option>
      <option value="jpeg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option><option value="avif">AVIF (smallest, slowest)</option><option value="gif">GIF</option><option value="bmp">BMP</option><option value="ico">ICO (website icon)</option>
    </select>
  </label>
  {#if to === 'bmp'}<p class="soft">BMP files are not compressed, so they are large.</p>
  {:else if to === 'ico'}<p class="soft">Makes one icon file with 16, 32, 48 and 256 pixel versions. Crop to a square first for the best fit.</p>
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
    {#if to === 'png' || to === 'webp'}
      <label class="check"><input type="checkbox" checked={s.lossless} onchange={(e) => editor.set({ lossless: e.currentTarget.checked })}> Keep every pixel exact (larger file)</label>
    {/if}
    {#if to === 'gif' || (to === 'png' && !s.lossless)}
      <Slider label="Colors" value={s.colors} min={2} max={256} onchange={(colors) => editor.set({ colors })} />
      <p class="soft">Fewer colors make a smaller file. For photos, JPG or WebP is much smaller.</p>
    {:else if !(to === 'webp' && s.lossless) && to !== 'png'}
      <Slider label="Quality" value={s.quality} min={1} max={100} onchange={(quality) => editor.set({ quality })} />
      <label class="check"><input type="checkbox" checked={s.neverLarger} onchange={(e) => editor.set({ neverLarger: e.currentTarget.checked })}> Never larger than the original</label>
    {/if}
  {/if}
  {/if}
  {#if item.frames > 1 && to !== 'gif'}<p>Only GIF keeps the animation. This saves one frame.</p>{/if}
  {#if to === 'jpeg' && item.format !== 'jpeg'}<p class="soft">JPG has no transparency, so clear areas turn white.</p>{/if}
  <p class="soft">Location and camera details are removed.</p>
  <div class="apply">
  {#if editor.items.length > 1}
    <button class="main wide" onclick={() => editor.compress(true)}>{verb.replace('Convert', 'Convert all')}{verb === 'Compress' ? ' all' : ''} ({editor.items.length} {editor.words})</button>
    <button class={{ wide: !item.output }} onclick={() => editor.compress(false)} disabled={item.working || done}>{done ? 'This image is done' : 'Only this image'}</button>
  {:else}
    <button class={{ wide: !item.output, main: !done }} onclick={() => editor.compress(false)} disabled={item.working || done}>{item.working ? 'Working…' : done ? 'Done' : verb}</button>
  {/if}
  {#if item.output}<button onclick={() => editor.change(() => { item.output = null; })}>Undo compression</button>{/if}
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
    <Slider label="Size" value={stamp.size} min={1} max={100} unit="%" onchange={(size) => editStamp({ size })} />
    <Slider label="Opacity" value={stamp.opacity} min={5} max={100} unit="%" onchange={(opacity) => editStamp({ opacity })} />
    <Slider label="Angle" value={stamp.angle} min={-180} max={180} unit="°" onchange={(angle) => editStamp({ angle })} />
    <label class="check"><input type="checkbox" checked={stamp.repeat} onchange={(e) => editStamp({ repeat: e.currentTarget.checked })}> Repeat across the {thing}</label>
    {#if !stamp.repeat}<p class="soft">Drag the picture to move it.</p>{/if}
    {#if item.video}<TimeSpan {item} value={stamp} name="This picture" onchange={editStamp} />{/if}
    <button onclick={() => { const { id } = stamp!; editor.edit('stamp-remove', (d) => ({ ...d, stamps: d.stamps.filter((p) => p.id !== id) })); }}>Remove this picture</button>
  {:else}<p>Put a logo, signature or sticker on the {thing}.</p>{/if}

{:else if editor.tool === 'details'}
  <Details {item} />

{:else if editor.tool === 'crop'}
  <fieldset class="choices"><legend>Shape</legend>
    {#each ratios as [name, value]}<button aria-pressed={ratioName === name} onclick={() => pickRatio(name, value)}>{name}</button>{/each}
  </fieldset>
  <div class="pair">
    {#each [['w', 'Width'], ['h', 'Height'], ['x', 'From left'], ['y', 'From top']] as const as [key, name]}
      <label class="field">{name}<input type="number" min="0" value={crop[key]} onchange={(e) => { cropField(key, e.currentTarget.valueAsNumber); e.currentTarget.value = String(crop[key]); }}></label>
    {/each}
  </div>

{:else if editor.tool === 'rotate'}
  <div class="pair">
    <button onclick={() => shape('turn', (e, i) => turnLeft(e, i.w, i.h))}>Turn left</button>
    <button onclick={() => shape('turn', (e, i) => turnRight(e, i.w, i.h))}>Turn right</button>
    <button onclick={() => shape('flip', (e, i) => flip(e, 'h', i.w, i.h))}>Flip across</button>
    <button onclick={() => shape('flip', (e, i) => flip(e, 'v', i.w, i.h))}>Flip up and down</button>
  </div>
  <Slider label="Straighten" value={doc.shape.angle} min={-45} max={45} step={0.1} unit="°" onchange={tilt} ondone={() => bases.clear()} />

{:else if editor.tool === 'resize'}
  <label class="field">Resize by
    <select value={doc.resize.mode} onchange={(e) => { const mode = e.currentTarget.value as Resize['mode']; part('resize', { mode, value: resizeStart[mode](), ...(mode === 'exact' && { height: before.h, fit: 'cover', fill: item.video ? '#000000' : '#ffffff' }) }); }}>
      <option value="none">Keep the size</option><option value="percent">Percent</option><option value="longest">Longest side, at most</option><option value="width">Width</option><option value="height">Height</option><option value="exact">Exact width and height</option>
    </select>
  </label>
  {#if doc.resize.mode === 'percent'}
    <Slider label="Percent" value={doc.resize.value} min={1} max={400} unit="%" onchange={(value) => part('resize', { value })} />
  {:else if doc.resize.mode === 'exact'}
    <div class="pair">
      <label class="field">Width<input type="number" min="1" max="16000" value={doc.resize.value} onchange={(e) => { const value = whole(e.currentTarget.valueAsNumber, doc.resize.value); part('resize', { value }); e.currentTarget.value = String(value); }}></label>
      <label class="field">Height<input type="number" min="1" max="16000" value={doc.resize.height} onchange={(e) => { const height = whole(e.currentTarget.valueAsNumber, doc.resize.height); part('resize', { height }); e.currentTarget.value = String(height); }}></label>
    </div>
    <fieldset class="choices"><legend>Shape</legend>
      {#each [['1:1', 1], ['9:16', 9 / 16], ['16:9', 16 / 9], ['4:5', 4 / 5], ['4:3', 4 / 3]] as const as [name, shape]}
        <button aria-pressed={Math.abs(doc.resize.value / (doc.resize.height ?? 1) - shape) < 0.005} onclick={() => { const s = around(before, shape); part('resize', { value: s.w, height: s.h, fit: doc.resize.fit === 'stretch' ? 'contain' : fit }); }}>{name}</button>
      {/each}
    </fieldset>
    <label class="field">If the shape differs<select value={fit} onchange={(e) => part('resize', { fit: e.currentTarget.value as Resize['fit'] })}><option value="cover">Cut off the edges</option><option value="contain">Add space around it</option><option value="stretch">Stretch it</option></select></label>
    {#if fit === 'contain'}
      <label class="field">Fill the space with<select value={doc.resize.back ?? 'color'} onchange={(e) => part('resize', { back: e.currentTarget.value as Resize['back'] })}><option value="color">A color</option><option value="blur">A blurred copy</option></select></label>
      {#if doc.resize.back !== 'blur'}
      <ColorField label="Space color" value={doc.resize.fill ?? '#ffffff'} disabled={doc.resize.fill === null} onchange={(color) => part('resize', { fill: color })} />
      {#if !item.video}<label class="check"><input type="checkbox" checked={doc.resize.fill === null} onchange={(e) => part('resize', { fill: e.currentTarget.checked ? null : '#ffffff' })}> Transparent space</label>{/if}
      {#if doc.resize.fill === null && to === 'jpeg'}<p class="soft">JPG has no transparency, so the space will be white.</p>{/if}
      {/if}
    {/if}
  {:else if doc.resize.mode !== 'none'}
    <label class="field">Pixels<input type="number" min="1" max="16000" value={doc.resize.value} onchange={(e) => { const v = Math.round(e.currentTarget.valueAsNumber); if (v >= 1 && v <= 16000) part('resize', { value: v }); else e.currentTarget.value = String(doc.resize.value); }}></label>
  {/if}
  <p>{before.w} × {before.h} becomes {result.w} × {result.h} px</p>
  {#if sized.inner.w > sized.crop.w * doc.upscale.scale || sized.inner.h > sized.crop.h * doc.upscale.scale}<p class="soft">Enlarging here can't add detail, so the image will look softer.{item.video ? '' : ' The AI upscaler keeps it sharper.'}</p>{/if}

{:else if editor.tool === 'upscale'}
  <Upscale {item} />

{:else if editor.tool === 'frame'}
  <Slider label="Rounded corners" value={f.radius} min={0} max={50} unit="%" onchange={(radius) => setFrame({ radius })} />
  {#if f.radius > 0 && item.video}<p class="soft">A video has no clear parts, so what lies outside the corners gets the space color.</p>{/if}
  {#if f.radius > 0 && to === 'jpeg'}<p class="soft">JPG has no transparency, so the corners will be white. Choose PNG or WebP under Compress and convert.</p>{/if}
  <Slider label="Border" value={f.border} min={0} max={25} step={0.5} unit="%" onchange={(border) => setFrame({ border })} />
  <ColorField label="Border color" value={f.borderColor} onchange={(color) => setFrame({ borderColor: color })} />
  <Slider label="Space around" value={f.padding} min={0} max={50} unit="%" onchange={(padding) => setFrame({ padding })} />
  <ColorField label="Space color" value={f.paddingColor ?? '#ffffff'} disabled={f.paddingColor === null} onchange={(color) => setFrame({ paddingColor: color })} />
  {#if !item.video}<label class="check"><input type="checkbox" checked={f.paddingColor === null} onchange={(e) => setFrame({ paddingColor: e.currentTarget.checked ? null : '#ffffff' })}> Transparent space</label>{/if}

{:else if editor.tool === 'adjust'}
  {#each [['brightness', 'Brightness', 100], ['contrast', 'Contrast', 100], ['highlights', 'Highlights', 100], ['shadows', 'Shadows', 100], ['saturation', 'Saturation', 100], ['warmth', 'Warmth', 100], ['hue', 'Hue', 180]] as const as [key, name, max]}
    <Slider label={name} value={doc.adjust[key]} min={-max} {max} onchange={(v) => part('adjust', { [key]: v } as Partial<Adjust>)} />
  {/each}

{:else if editor.tool === 'curves'}
  <CurveEditor curves={doc.curves} onchange={(change) => part('curves', change)} />

{:else if editor.tool === 'looks'}
  <fieldset class="choices"><legend>Look</legend>
    {#each looks as [look, name]}<button aria-pressed={doc.effects.look === look} onclick={() => part('effects', { look })}>{name}</button>{/each}
  </fieldset>
  {#if ['threshold', 'dither', 'posterize'].includes(doc.effects.look)}
    <Slider label={doc.effects.look === 'posterize' ? 'Strength' : 'More black'} value={doc.effects.level} min={0} max={100} onchange={(level) => part('effects', { level })} />
  {/if}

{:else if editor.tool === 'effects'}
  {#each [['blur', 'Blur'], ['sharpen', 'Sharpen'], ['pixelate', 'Pixelate'], ['noise', 'Grain'], ['vignette', 'Dark edges']] as const as [key, name]}
    <Slider label={name} value={doc.effects[key]} min={0} max={100} onchange={(v) => part('effects', { [key]: v } as Partial<Effects>)} />
  {/each}

{:else if editor.tool === 'transparency'}
  <label class="check"><input type="checkbox" checked={t.remove.on} onchange={(e) => setClear({ remove: { ...t.remove, on: e.currentTarget.checked } })}> Make one color transparent</label>
  {#if t.remove.on}
    <ColorField label="Color to remove" value={t.remove.color} source onchange={(color) => setClear({ remove: { ...t.remove, color } })} />
    <Slider label="Similar colors too" value={t.remove.tolerance} min={0} max={60} unit="%" onchange={(tolerance) => setClear({ remove: { ...t.remove, tolerance } })} />
    <label class="check"><input type="checkbox" checked={t.remove.edgesOnly} onchange={(e) => setClear({ remove: { ...t.remove, edgesOnly: e.currentTarget.checked } })}> Only areas that touch the edge</label>
  {/if}
  <Slider label="Opacity" value={t.opacity} min={0} max={100} unit="%" onchange={(opacity) => setClear({ opacity })} />
  <label class="check"><input type="checkbox" checked={t.fill !== null} onchange={(e) => setClear({ fill: e.currentTarget.checked ? '#ffffff' : null })}> Fill transparent areas</label>
  {#if t.fill !== null}<ColorField label="Fill color" value={t.fill} onchange={(color) => setClear({ fill: color })} />{/if}
  {#if to === 'jpeg'}<p class="soft">JPG has no transparency. Choose PNG or WebP under Compress and convert to keep it.</p>{/if}

{:else if editor.tool === 'hide'}
  <p>Drag on the {thing} to cover an area.</p>
  {#if box}
    <label class="field">Cover with
      <select value={box.style} onchange={(e) => editBox({ style: e.currentTarget.value as HideBox['style'] })}><option value="solid">Solid color</option><option value="pixelate">Pixels</option><option value="blur">Blur</option></select>
    </label>
    {#if box.style === 'solid'}
      <ColorField label="Color" value={box.color} onchange={(color) => editBox({ color })} />
    {:else}
      <Slider label="Strength" value={box.strength} min={10} max={100} onchange={(strength) => editBox({ strength })} />
      <p class="soft">Text and numbers can sometimes be worked out from pixels or blur. Use a solid color for anything private.</p>
    {/if}
    {#if item.video}<TimeSpan {item} value={box} name="This area" onchange={editBox} />{/if}
    <button onclick={() => { const { id } = box!; editor.edit('hide-remove', (d) => ({ ...d, hide: d.hide.filter((h) => h.id !== id) })); }}>Remove this area</button>
  {/if}

{:else if editor.tool === 'draw'}
  <Draw {item} bind:active />

{:else if editor.tool === 'text'}
  <div class="add"><button onclick={() => addText('plain')}>Add text</button><button onclick={() => addText('watermark')}>Add watermark</button><button onclick={() => addText('caption')}>Add meme caption</button></div>
  {#if label}
    <label class="field">Text<textarea rows="2" value={label.text} oninput={(e) => editText({ text: e.currentTarget.value })}></textarea></label>
    <label class="field">Font<select value={label.font} onchange={(e) => editText({ font: e.currentTarget.value })}>{#each fonts as [value, name]}<option {value}>{name}</option>{/each}</select></label>
    <Slider label="Size" value={label.size} min={1} max={50} step={0.5} unit="%" onchange={(size) => editText({ size })} />
    <Slider label="Opacity" value={label.opacity} min={5} max={100} unit="%" onchange={(opacity) => editText({ opacity })} />
    <Slider label="Angle" value={label.angle} min={-180} max={180} unit="°" onchange={(angle) => editText({ angle })} />
    <ColorField label="Color" value={label.color} onchange={(color) => editText({ color })} />
    <label class="check"><input type="checkbox" checked={label.bold} onchange={(e) => editText({ bold: e.currentTarget.checked })}> Bold</label>
    <label class="check"><input type="checkbox" checked={label.outline} onchange={(e) => editText({ outline: e.currentTarget.checked })}> Outline</label>
    <label class="check"><input type="checkbox" checked={label.repeat} onchange={(e) => editText({ repeat: e.currentTarget.checked })}> Repeat across the {thing}</label>
    {#if !label.repeat}<p class="soft">Drag the text on the {thing} to move it.</p>{/if}
    {#if item.video}<TimeSpan {item} value={label} name="This text" onchange={editText} />{/if}
    <button onclick={() => { const { id } = label!; editor.edit('text-remove', (d) => ({ ...d, text: d.text.filter((t) => t.id !== id) })); }}>Remove this text</button>
  {/if}
{/if}

<style>
  .add { display: grid; gap: 6px; }
  fieldset { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .setups legend { grid-column: 1 / -1; }
  .choices { gap: 6px; }
  p { margin: 0; }
</style>
