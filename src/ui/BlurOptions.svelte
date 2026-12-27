<script lang="ts">
  import { defaultDoc, type Doc, type Smear } from '../lib/doc';
  import AreaOptions from './AreaOptions.svelte';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  /** Motion and zoom blur, background blur, or noise reduction, whichever tool is open. */
  let { item, doc }: { item: Item; doc: Doc } = $props();
  const smear = (change: Partial<Smear>) => editor.edit(`smear-${Object.keys(change)}`, (d) => ({ ...d, smear: { ...d.smear, ...change } }));
  const bokeh = (change: Partial<Doc['bokeh']>, label: string) => editor.edit(`bokeh-${label}`, (d) => ({ ...d, bokeh: { ...d.bokeh, ...change } }));
  const s = $derived(doc.smear);
  const kinds = [['none', 'None'], ['motion', 'Motion'], ['spin', 'Spin'], ['zoom', 'Zoom']] as const;
</script>

{#if editor.tool === 'motion'}
  <fieldset><legend>Kind of blur</legend>
    {#each kinds as [kind, name]}<button aria-pressed={s.kind === kind} onclick={() => smear({ kind })}>{name}</button>{/each}
  </fieldset>
  {#if s.kind !== 'none'}
    <Slider label="Strength" normal={defaultDoc.smear.amount} value={s.amount} min={1} max={100} onchange={(amount) => smear({ amount })} />
    {#if s.kind === 'motion'}
      <Slider label="Direction" normal={0} value={s.angle} min={-90} max={90} unit="°" onchange={(angle) => smear({ angle })} />
    {:else}
      <p class="soft">Click the image to set the center.</p>
      <Slider label="Center across" normal={50} value={Math.round(s.x * 100)} min={0} max={100} unit="%" onchange={(v) => smear({ x: v / 100 })} />
      <Slider label="Center down" normal={50} value={Math.round(s.y * 100)} min={0} max={100} unit="%" onchange={(v) => smear({ y: v / 100 })} />
    {/if}
  {/if}
{:else if editor.tool === 'bokeh'}
  <p class="soft">Select what stays sharp. Everything around it is blurred.</p>
  {#if doc.bokeh.keep}<Slider label="Blur" normal={40} value={doc.bokeh.amount} min={0} max={100} onchange={(amount) => bokeh({ amount }, 'amount')} />{/if}
  {#if doc.area}<button onclick={() => bokeh({ keep: doc.area, amount: doc.bokeh.amount || 40 }, 'take')}>Keep the selected area sharp</button>{/if}
  <AreaOptions {item} value={doc.bokeh.keep} onchange={(keep, label) => bokeh({ keep, amount: keep ? doc.bokeh.amount || 40 : 0 }, label)} />
{:else}
  <Slider label="Strength" normal={0} value={doc.denoise} min={0} max={100} onchange={(denoise) => editor.edit('denoise', (d) => ({ ...d, denoise }))} />
  <p class="soft">Smooths grain and color speckles and leaves edges sharp. Zoom in to judge it: on a large photo the preview takes a moment.</p>
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; } p { margin: 0; }
</style>
