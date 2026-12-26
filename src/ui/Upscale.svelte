<script lang="ts">
  import { canUpscale } from '../engine/upscale';
  import type { Doc } from '../lib/doc';
  import { layout } from '../lib/layout';
  import { tooLarge, type Upscale, type UpscaleModel } from '../lib/upscale';
  import { editor, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const doc = $derived(editor.view(item)), size = $derived(layout(doc, item.w, item.h));
  const with_ = (d: Doc, change: Partial<Upscale>): Doc => ({ ...d, upscale: { ...d.upscale, ...change } });
  const big = (d: Doc, scale: 2 | 4) => tooLarge(with_(d, { scale }), item.w, item.h);
  /** Leaves out videos, animations and images that would come out too large. */
  const skips = (i: Item, d: Doc) => !!i.video || i.frames > 1 || (d.upscale.scale > 1 && tooLarge(d, i.w, i.h));
  const set = (change: Partial<Upscale>) => editor.edit('upscale', (d, i) => {
    const next = with_(d, change);
    return skips(i, next) ? d : next;
  });
  const left = $derived(doc.upscale.scale > 1 ? editor.items.filter((i) => skips(i, with_(editor.view(i), doc.upscale))).length : 0);
  const models: [UpscaleModel, string][] = [['best', 'Best'], ['fast', 'Fast, about 3 times quicker']];
</script>

{#if item.frames > 1}
  <p>The AI upscaler works on still images. To upscale one frame, save it from Animation first.</p>
{:else}
  {#await canUpscale() then able}
    {#if !able}
      <p>This browser can't run the AI upscaler. It needs WebGPU, which current versions of Chrome, Edge, Safari and Firefox have on most computers. Resize still works here.</p>
    {:else}
      <fieldset class="scales"><legend>Enlarge</legend>
        {#each [2, 4] as const as scale}<button aria-pressed={doc.upscale.scale === scale} disabled={big(doc, scale)} onclick={() => set({ scale })}>{scale}×</button>{/each}
      </fieldset>
      {#if big(doc, 2)}<p>This image is too large to upscale. Crop it first.</p>
      {:else if big(doc, 4)}<p class="soft">4× would be too large. Crop the image first to use it.</p>{/if}
      <fieldset><legend>Model</legend>
        {#each models as [model, name]}<label><input type="radio" name="model" checked={doc.upscale.model === model} disabled={doc.upscale.scale === 1} onchange={() => set({ model })}> {name}</label>{/each}
      </fieldset>
      {#if doc.upscale.scale > 1}<p>{size.crop.w} × {size.crop.h} becomes {size.crop.w * doc.upscale.scale} × {size.crop.h * doc.upscale.scale} px</p>{/if}
      {#if left}<p class="soft">Apply to all leaves out {left} of the open files, because they are videos, animations or too large.</p>{/if}
      <p class="soft">Runs on this computer when you apply it, and larger images take longer. Until then the preview is an ordinary enlargement.</p>
      <p class="soft">It is made for photos. Added detail is a guess, so check small text and faces.</p>
    {/if}
  {/await}
{/if}

<style>
  fieldset { display: grid; gap: 6px; }
  .scales { grid-template-columns: 1fr 1fr; } .scales legend { grid-column: 1 / -1; }
  p { margin: 0; }
</style>
