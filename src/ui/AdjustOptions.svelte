<script lang="ts">
  import { still } from '../engine/source';
  import { render } from '../engine/render';
  import { defaultDoc, type Adjust, type Doc } from '../lib/doc';
  import { autoFix, histogram } from '../lib/histogram';
  import Histogram from './Histogram.svelte';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  let { item, doc }: { item: Item; doc: Doc } = $props();
  const set = (change: Partial<Adjust>, label = Object.keys(change).join()) => editor.edit(`adjust-${label}`, (d) => ({ ...d, adjust: { ...d.adjust, ...change } }));
  let working = $state(false);

  /** Looks at the picture as it is cropped, without any color edits. */
  async function auto() {
    working = true;
    try {
      const picture = await still(item, doc);
      const ctx = render(picture, { ...defaultDoc, shape: doc.shape }, 512);
      picture.bitmap.close();
      set(autoFix(histogram(ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data)), 'auto');
    } finally { working = false; }
  }
  const sliders: [keyof Adjust, string, number][][] = [
    [['exposure', 'Exposure', 100], ['brightness', 'Brightness', 100], ['contrast', 'Contrast', 100], ['highlights', 'Highlights', 100], ['shadows', 'Shadows', 100], ['whites', 'Whites', 100], ['blacks', 'Blacks', 100]],
    [['saturation', 'Saturation', 100], ['vibrance', 'Vibrance', 100], ['warmth', 'Warmth', 100], ['tint', 'Tint', 100], ['hue', 'Hue', 180]],
  ];
</script>

{#if !item.video}
  <button onclick={auto} disabled={working || item.blank}>Fix automatically</button>
  {#if editor.histogram && !item.blank}<Histogram data={editor.histogram} />{/if}
{/if}
{#each sliders as group, i}
  <h3>{i ? 'Color' : 'Light'}</h3>
  {#each group as [key, name, max]}
    <Slider label={name} normal={0} value={doc.adjust[key]} min={-max} {max} onchange={(v) => set({ [key]: v })} />
  {/each}
{/each}

<style>
  h3 { font-size: inherit; font-weight: 600; margin: 4px 0 -6px; }
</style>
