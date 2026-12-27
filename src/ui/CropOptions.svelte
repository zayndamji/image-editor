<script lang="ts">
  import { still } from '../engine/source';
  import { render } from '../engine/render';
  import { defaultDoc, type Doc } from '../lib/doc';
  import { effectiveCrop, fitRatio, limitCrop, orientedSize, roundCrop } from '../lib/geometry';
  import { contentBounds } from '../lib/trim';
  import { cropAll } from './crop';
  import { editor, type Item } from './store.svelte';

  let { item, doc, ratio = $bindable() }: { item: Item; doc: Doc; ratio: number | null } = $props();
  const full = $derived(orientedSize(item.w, item.h, doc.shape.turns));
  const crop = $derived(roundCrop(effectiveCrop(doc.shape, item.w, item.h), doc.shape.angle !== 0));
  const ratios = $derived<[string, number | null][]>([['Free', null], ['Original', full.w / full.h], ['1:1', 1], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9], ['3:4', 3 / 4], ['2:3', 2 / 3], ['9:16', 9 / 16], ['4:5', 4 / 5], ['5:4', 5 / 4]]);
  let chosen = $state('Free'), wide = $state(5), high = $state(7), note = $state('');
  const shown = $derived(doc.shape.circle ? 'Circle' : chosen);

  function circle(on: boolean) {
    if (!!doc.shape.circle !== on) editor.edit('crop', (d) => ({ ...d, shape: { ...d.shape, circle: on } }));
  }
  function pick(name: string, value: number | null) {
    chosen = name;
    ratio = value;
    circle(name === 'Circle');
    if (value) cropAll(item, fitRatio(value, full.w, full.h, doc.shape.angle), value);
  }
  function field(key: 'x' | 'y' | 'w' | 'h', v: number) {
    if (!Number.isFinite(v)) return;
    const next = { ...crop, [key]: Math.max(key === 'w' || key === 'h' ? 1 : 0, Math.round(v)) };
    if (ratio && key === 'w') next.h = next.w / ratio;
    if (ratio && key === 'h') next.w = next.h * ratio;
    next.x = Math.min(next.x, Math.max(0, full.w - next.w));
    next.y = Math.min(next.y, Math.max(0, full.h - next.h));
    cropAll(item, limitCrop({ ...crop, w: Math.min(crop.w, next.w), h: Math.min(crop.h, next.h) }, next, full.w, full.h, doc.shape.angle, !ratio), ratio);
  }
  /** Cuts off the plain or clear border around this image. It reads the whole image, so only on request. */
  async function trim() {
    note = '';
    // Looks inside the crop there is now, so trimming again finds nothing more.
    const picture = await still(item, doc), shape = { ...doc.shape, circle: false, angle: 0 };
    const ctx = render(picture, { ...defaultDoc, shape });
    picture.bitmap.close();
    const { width, height } = ctx.canvas, found = contentBounds(ctx.getImageData(0, 0, width, height).data, width, height);
    if (!found) { note = 'There are no empty edges to trim.'; return; }
    ratio = null;
    chosen = 'Free';
    const from = roundCrop(effectiveCrop(shape, item.w, item.h));
    editor.edit('trim-edges', (d, other) => (other === item ? { ...d, shape: { ...shape, crop: { ...found, x: from.x + found.x, y: from.y + found.y } } } : d));
  }
</script>

<fieldset><legend>Shape</legend>
  {#each ratios as [name, value]}<button aria-pressed={shown === name} onclick={() => pick(name, value)}>{name}</button>{/each}
  {#if !item.video}<button aria-pressed={shown === 'Circle'} onclick={() => pick('Circle', 1)}>Circle</button>{/if}
</fieldset>
<div class="pair">
  {#each [['w', 'Width'], ['h', 'Height'], ['x', 'From left'], ['y', 'From top']] as const as [key, name]}
    <label class="field">{name}<input type="number" min="0" value={item.blank ? '' : crop[key]} disabled={item.blank} onchange={(e) => { field(key, e.currentTarget.valueAsNumber); e.currentTarget.value = String(crop[key]); }}></label>
  {/each}
</div>
{#if item.blank}<p class="soft">Choose a shape now. Exact sizes can be typed once {item.video ? 'a video' : 'an image'} is open.</p>{/if}
<details>
  <summary>Your own ratio</summary>
  <div class="own">
    <label class="field">Ratio, across<input type="number" min="0.1" step="any" bind:value={wide}></label>
    <label class="field">Ratio, up<input type="number" min="0.1" step="any" bind:value={high}></label>
    <button onclick={() => { if (wide > 0 && high > 0) pick('Own', wide / high); }}>Use</button>
  </div>
</details>
{#if !item.video}
  <button onclick={trim} disabled={item.blank}>Trim empty edges</button>
  <p class="soft" role="status">{note || 'Cuts off a plain or clear border. JPG has no clear areas, so save a circle as PNG or WebP.'}</p>
{/if}

<style>
  fieldset { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  fieldset button { padding-inline: 4px; }
  summary { cursor: pointer; }
  .own { display: grid; grid-template-columns: 1fr 1fr auto; gap: 10px; align-items: end; margin-top: 10px; }
  p { margin: 0; }
</style>
