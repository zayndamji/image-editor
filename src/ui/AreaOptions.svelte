<script lang="ts">
  import { boxArea, type Area } from '../lib/area';
  import ColorField from './ColorField.svelte';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  /** Chooses a shape to select with, and changes the selection made. Drawing it happens on the image. */
  let { item, value, onchange }: { item: Item; value: Area | null; onchange: (area: Area | null, label: string) => void } = $props();
  const shapes = [['rect', 'Box'], ['oval', 'Oval'], ['free', 'Freehand'], ['color', 'Similar color']] as const;
  const set = (change: Partial<Area>) => onchange({ ...value!, ...change }, Object.keys(change).join());
  const percent = (v: number, of: number) => Math.round((v / of) * 1000) / 10;
  function choose(shape: Area['shape']) {
    editor.selecting = shape;
    if (value && (shape === 'rect' || shape === 'oval') && (value.shape === 'rect' || value.shape === 'oval')) set({ shape });
  }
  const middle = () => onchange({ ...boxArea(item.w / 4, item.h / 4, item.w / 2, item.h / 2), shape: editor.selecting === 'oval' ? 'oval' : 'rect' }, 'middle');
  const sides = [['Left', 'x', 'w'], ['Top', 'y', 'h'], ['Width', 'w', 'w'], ['Height', 'h', 'h']] as const;
</script>

<fieldset><legend>Select by</legend>
  {#each shapes as [shape, name]}<button aria-pressed={editor.selecting === shape} onclick={() => choose(shape)}>{name}</button>{/each}
</fieldset>
<p class="soft">{editor.selecting === 'color' ? 'Click the color on the image.' : editor.selecting === 'free' ? 'Draw around the part on the image.' : 'Drag across the part on the image.'}</p>
{#if !value}
  {#if editor.selecting === 'rect' || editor.selecting === 'oval'}<button onclick={middle} disabled={item.blank}>Start in the middle</button>{/if}
  {#if editor.selecting === 'color'}<button disabled={item.blank} onclick={() => onchange({ ...boxArea(0, 0, 0, 0), shape: 'color' }, 'color')}>Choose a color instead</button>{/if}
{:else}
  {#if value.shape === 'rect' || value.shape === 'oval'}
    {#each sides as [name, key, along]}
      <Slider label={name} value={percent(value[key], along === 'w' ? item.w : item.h)} min={0} max={100} step={0.1} unit="%" onchange={(v) => set({ [key]: (v / 100) * (along === 'w' ? item.w : item.h) })} />
    {/each}
  {:else if value.shape === 'color'}
    <ColorField label="Color" value={value.color} source onchange={(color) => onchange({ ...value!, color, at: undefined }, 'color')} />
    <Slider label="Similar colors too" normal={15} value={value.tolerance} min={0} max={60} unit="%" onchange={(tolerance) => set({ tolerance })} />
    {#if value.at}<label class="check"><input type="checkbox" checked={value.connected} onchange={(e) => set({ connected: e.currentTarget.checked })}> Only what touches where you clicked</label>{/if}
  {/if}
  <Slider label="Soft edge" normal={0} value={value.feather} min={0} max={100} onchange={(feather) => set({ feather })} />
  <label class="check"><input type="checkbox" checked={value.invert} onchange={(e) => set({ invert: e.currentTarget.checked })}> Select everything else</label>
  <button onclick={() => onchange(null, 'remove')}>Remove the selection</button>
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; } p { margin: 0; }
</style>
