<script lang="ts">
  import type { Doc, Frame } from '../lib/doc';
  import { frameStyles } from '../lib/frames';
  import ColorField from './ColorField.svelte';
  import Slider from './Slider.svelte';
  import { editor } from './store.svelte';

  let { doc, jpeg, video }: { doc: Doc; jpeg: boolean; video: boolean } = $props();
  const f = $derived(doc.frame);
  const set = (change: Partial<Frame>, label = Object.keys(change).join()) => editor.edit(`frame-${label}`, (d) => ({ ...d, frame: { ...d.frame, ...change } }));
  const sides = ['Top', 'Right', 'Bottom', 'Left'], corners = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
  /** One of the four, keeping the others as they were. */
  const one = (all: number, four: number[] | null | undefined, i: number, v: number) => (four ?? [all, all, all, all]).map((old, k) => (k === i ? v : old)) as [number, number, number, number];
  const clear = $derived(f.corners?.some(Boolean) || f.radius > 0 || ((f.shadow ?? 0) > 0 && f.paddingColor === null));
</script>

<fieldset><legend>Ready-made frames</legend>
  {#each frameStyles as s}<button onclick={() => set(s.frame, `style-${s.name}`)}>{s.name}</button>{/each}
</fieldset>
<Slider label="Rounded corners" normal={0} value={f.radius} min={0} max={50} unit="%" onchange={(radius) => set({ radius, corners: null }, 'radius')} />
{#if clear && video}<p class="soft">A video has no clear parts, so what lies outside the corners gets the space color.</p>
{:else if clear && jpeg}<p class="soft">JPG has no transparency, so clear areas will be white. Choose PNG or WebP under Compress and convert.</p>{/if}
<Slider label="Border" normal={0} value={f.border} min={0} max={25} step={0.5} unit="%" onchange={(border) => set({ border, sides: null }, 'border')} />
<ColorField label="Border color" value={f.borderColor} onchange={(borderColor) => set({ borderColor })} />
<Slider label="Shadow" normal={0} value={f.shadow ?? 0} min={0} max={100} onchange={(shadow) => set({ shadow })} />
<Slider label="Space around" normal={0} value={f.padding} min={0} max={50} unit="%" onchange={(padding) => set({ padding })} />
<ColorField label="Space color" value={f.paddingColor ?? '#ffffff'} disabled={f.paddingColor === null} onchange={(paddingColor) => set({ paddingColor })} />
{#if !video}<label class="check"><input type="checkbox" checked={f.paddingColor === null} onchange={(e) => set({ paddingColor: e.currentTarget.checked ? null : '#ffffff' })}> Transparent space</label>{/if}
<details>
  <summary>Each side and corner</summary>
  <div class="more">
    <p class="soft">Border width on each side</p>
    {#each sides as name, i}<Slider label="{name} border" normal={f.border} value={f.sides?.[i] ?? f.border} min={0} max={25} step={0.5} unit="%" onchange={(v) => set({ sides: one(f.border, f.sides, i, v) }, `side-${i}`)} />{/each}
    <p class="soft">Rounding of each corner</p>
    {#each corners as name, i}<Slider label="{name} corner" normal={f.radius} value={f.corners?.[i] ?? f.radius} min={0} max={50} unit="%" onchange={(v) => set({ corners: one(f.radius, f.corners, i, v) }, `corner-${i}`)} />{/each}
  </div>
</details>

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; }
  summary { cursor: pointer; } .more { display: grid; gap: 14px; margin-top: 12px; }
  p { margin: 0; }
</style>
