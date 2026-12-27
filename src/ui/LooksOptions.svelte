<script lang="ts">
  import { defaultDoc, type Doc, type Effects, type Look } from '../lib/doc';
  import { presets } from '../lib/presets';
  import ColorField from './ColorField.svelte';
  import Slider from './Slider.svelte';
  import { editor } from './store.svelte';

  let { doc }: { doc: Doc } = $props();
  const set = (change: Partial<Effects>) => editor.edit(`effects-${Object.keys(change)}`, (d) => ({ ...d, effects: { ...d.effects, ...change } }));
  const e = $derived(doc.effects);
  const looks: [Look, string][] = [['none', 'None'], ['grayscale', 'Grayscale'], ['sepia', 'Sepia'], ['invert', 'Invert'], ['threshold', 'Black and white'], ['dither', 'Dithered'], ['posterize', 'Fewer colors'],
    ['duotone', 'Duotone'], ['solarize', 'Solarize'], ['halftone', 'Halftone'], ['glitch', 'Glitch'], ['emboss', 'Emboss'], ['edges', 'Edges']];
  /** What the one slider of a look is called, for those that have one. */
  const levels: Partial<Record<Look, string>> = { threshold: 'More black', dither: 'More black', posterize: 'Strength', solarize: 'Split', halftone: 'Dot size', glitch: 'Strength', emboss: 'Strength', edges: 'Strength' };
</script>

<fieldset><legend>Filter</legend>
  <button aria-pressed={e.preset === 'none'} onclick={() => set({ preset: 'none' })}>Original</button>
  {#each presets as p}<button aria-pressed={e.preset === p.id} onclick={() => set({ preset: p.id })}>{p.name}</button>{/each}
</fieldset>
{#if e.preset !== 'none'}<Slider label="Filter strength" normal={defaultDoc.effects.strength} value={e.strength} min={0} max={100} unit="%" onchange={(strength) => set({ strength })} />{/if}
<fieldset><legend>Look</legend>
  {#each looks as [look, name]}<button aria-pressed={e.look === look} onclick={() => set({ look })}>{name}</button>{/each}
</fieldset>
{#if levels[e.look]}<Slider label={levels[e.look]!} normal={defaultDoc.effects.level} value={e.level} min={0} max={100} onchange={(level) => set({ level })} />{/if}
{#if e.look === 'duotone'}
  <ColorField label="Dark parts" value={e.dark} onchange={(dark) => set({ dark })} />
  <ColorField label="Light parts" value={e.light} onchange={(light) => set({ light })} />
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
