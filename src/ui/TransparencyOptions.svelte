<script lang="ts">
  import type { Doc, Transparency } from '../lib/doc';
  import ColorField from './ColorField.svelte';
  import { readPicture } from './picture';
  import Slider from './Slider.svelte';
  import { defaultDoc } from '../lib/doc';
  import { isScreen } from '../lib/effects';
  import { player } from './player.svelte';
  import { editor } from './store.svelte';

  let { doc, jpeg, video }: { doc: Doc; jpeg: boolean; video: boolean } = $props();
  const t = $derived(doc.transparency), r = $derived(t.remove);
  const set = (change: Partial<Transparency>, label = Object.keys(change).join()) => editor.edit(`transparency-${label}`, (d) => ({ ...d, transparency: { ...d.transparency, ...change } }));
  const remove = (change: Partial<Transparency['remove']>) => set({ remove: { ...r, ...change } }, `remove-${Object.keys(change)}`);
  const more = $derived(r.more ?? []);
  const fill = $derived(t.backdrop ? 'picture' : t.fill === null ? 'none' : t.fillTo ? 'gradient' : 'color');
  let note = $state(''), noScreen = $state(false);
  /** Just switched on by hand, so the next click on the image picks the color. */
  let asking = $state(false);

  function fillWith(kind: string) {
    const color = t.fill ?? '#ffffff';
    set({ fill: kind === 'none' ? null : color, fillTo: kind === 'gradient' ? t.fillTo ?? '#4a7fd6' : null, backdrop: null }, 'kind');
  }
  /** The color in the upper corners of the frame shown, where a screen usually is. Null while there is no frame. */
  function corners(): string | null {
    const frame = player.picture(defaultDoc);
    if (!frame) return null;
    const c = new OffscreenCanvas(2, 1).getContext('2d')!, w = frame.width, h = frame.height;
    for (const [i, x] of [0.02, 0.9].entries()) c.drawImage(frame, w * x, h * 0.03, w * 0.08, h * 0.08, i, 0, 1, 1);
    const d = c.getImageData(0, 0, 2, 1).data;
    return `#${[0, 1, 2].map((k) => Math.round((d[k] + d[k + 4]) / 2).toString(16).padStart(2, '0')).join('')}`;
  }
  function turnOn(on: boolean) {
    noScreen = false;
    asking = on && !video && !!editor.selected;
    if (!on || !video) return remove({ on });
    // A wall or a sky in the corners would take whatever is that color out of the whole picture, so only green or blue counts.
    const found = editor.selected && corners(), screen = !!found && isScreen(found);
    noScreen = !!editor.selected && !screen;
    set({ remove: { ...r, on, color: screen ? found! : '#00b140', tolerance: 18, soft: 15 }, ...(t.fill === null && !t.backdrop && { fill: '#ffffff' }) }, 'remove-on');
  }
  async function background(file: File | undefined) {
    if (!file) return;
    note = '';
    try { set({ backdrop: await readPicture(file, 2400), fill: null, fillTo: null }, 'picture'); } catch { note = `${file.name} could not be opened.`; }
  }
</script>

<label class="check"><input type="checkbox" checked={r.on} onchange={(e) => turnOn(e.currentTarget.checked)}> {video ? 'Replace the color of the screen' : 'Make one color transparent'}</label>
{#if video}<p class="soft">For something filmed in front of a green or blue screen, or a plain wall.</p>{/if}
{#if r.on}
  {#if noScreen}<p role="status">No green or blue screen was found in the corners. Press Pick and click the color to remove.</p>{/if}
  <ColorField label="Color to remove" value={r.color} ask={asking} source onchange={(color) => remove({ color })} />
  {#each more as color, i}
    <div class="extra">
      <ColorField label="Also remove {i + 1}" value={color} source onchange={(next) => remove({ more: more.map((c, k) => (k === i ? next : c)) })} />
      <button onclick={() => remove({ more: more.filter((_, k) => k !== i) })}>Remove color {i + 1}</button>
    </div>
  {/each}
  <button onclick={() => remove({ more: [...more, '#000000'] })}>Add another color</button>
  <Slider label="Similar colors too" normal={video ? 18 : defaultDoc.transparency.remove.tolerance} value={r.tolerance} min={0} max={60} unit="%" onchange={(tolerance) => remove({ tolerance })} />
  <Slider label="Soft edges" normal={video ? 15 : 0} value={r.soft ?? 0} min={0} max={100} onchange={(soft) => remove({ soft })} />
  {#if !video}<label class="check"><input type="checkbox" checked={r.edgesOnly} onchange={(e) => remove({ edgesOnly: e.currentTarget.checked })}> Only areas that touch the edge</label>{/if}
{/if}
{#if !video}<Slider label="Opacity" normal={100} value={t.opacity} min={0} max={100} unit="%" onchange={(opacity) => set({ opacity })} />{/if}
{#if r.on || !video}
<label class="field">{video ? 'Put behind it' : 'Behind clear areas'}
  <select value={fill} onchange={(e) => fillWith(e.currentTarget.value)}>
    <option value="none">{video ? 'Black' : 'Nothing'}</option><option value="color">One color</option><option value="gradient">Gradient</option>
    {#if t.backdrop}<option value="picture">A picture</option>{/if}
  </select>
</label>
<label class="file">Use a picture as background<input type="file" accept="image/*,.svg" onchange={(e) => { void background(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }}></label>
{#if note}<p role="alert">{note}</p>{/if}
{#if fill === 'color' || fill === 'gradient'}<ColorField label="Fill color" value={t.fill!} onchange={(color) => set({ fill: color })} />{/if}
{#if fill === 'gradient'}
  <ColorField label="Second color" value={t.fillTo!} onchange={(fillTo) => set({ fillTo })} />
  <label class="check"><input type="checkbox" checked={t.across ?? false} onchange={(e) => set({ across: e.currentTarget.checked })}> Left to right</label>
{/if}
{/if}
{#if jpeg && !video}<p class="soft">JPG has no transparency. Choose PNG or WebP under Compress and convert to keep it.</p>{/if}

<style>
  .extra { display: grid; gap: 4px; } p { margin: 0; }
</style>
