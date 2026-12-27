<script lang="ts">
  import type { Doc } from '../lib/doc';
  import { perspectiveRect, shapeAround, type Distort } from '../lib/warp';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  /** Straightening perspective, or skew, swirl, wave and fisheye, whichever tool is open. */
  let { item, doc }: { item: Item; doc: Doc } = $props();
  const set = (change: Partial<Distort>) => editor.edit(`distort-${Object.keys(change)}`, (d) => ({ ...d, distort: { ...d.distort, ...change } }));
  const sliders = [['skewX', 'Skew across', -100], ['skewY', 'Skew down', -100], ['swirl', 'Swirl', -100], ['wave', 'Wave', 0]] as const;
  function keepOnly(only: boolean) {
    editor.edit('perspective-only', (d, i) => {
      if (!d.perspective) return d;
      return { ...d, perspective: { ...d.perspective, only }, shape: only ? shapeAround(d.shape, perspectiveRect(d.perspective.corners, i.w, i.h), i.w, i.h) : { ...d.shape, crop: null } };
    });
  }
</script>

{#if editor.tool === 'perspective'}
  <p>Drag the four corners onto the corners of a page, sign or wall. It becomes a straight rectangle.</p>
  <fieldset><legend>Show</legend>
    <button aria-pressed={!editor.showResult} onclick={() => (editor.showResult = false)}>Corners</button>
    <button aria-pressed={editor.showResult} onclick={() => (editor.showResult = true)}>Result</button>
  </fieldset>
  {#if doc.perspective}
    {const r = $derived(perspectiveRect(doc.perspective.corners, item.w, item.h))}
    <label class="check"><input type="checkbox" checked={doc.perspective.only} onchange={(e) => keepOnly(e.currentTarget.checked)}> Keep only what is inside the corners ({r.w} × {r.h} px)</label>
  {/if}
{:else}
  {#each sliders as [key, name, min]}
    <Slider label={name} value={doc.distort[key]} {min} max={100} onchange={(v) => set({ [key]: v })} />
  {/each}
  {#if doc.distort.wave}<Slider label="Wave length" value={doc.distort.length} min={5} max={60} unit="%" onchange={(length) => set({ length })} />{/if}
  <Slider label="Fisheye" value={doc.distort.lens} min={-100} max={100} onchange={(lens) => set({ lens })} />
  <p class="soft">Fisheye to the right bulges the middle. To the left it straightens the curved lines of a wide or fisheye lens.</p>
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; } p { margin: 0; }
</style>
