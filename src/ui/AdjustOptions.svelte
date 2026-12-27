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
  type Row = [keyof Adjust, string, number];
  const main: [string, Row[]][] = [
    ['Light', [['exposure', 'Exposure', 100], ['brightness', 'Brightness', 100], ['contrast', 'Contrast', 100], ['highlights', 'Highlights', 100], ['shadows', 'Shadows', 100]]],
    ['Color', [['saturation', 'Saturation', 100], ['warmth', 'Warmth', 100]]],
  ];
  const rare: Row[] = [['whites', 'Whites', 100], ['blacks', 'Blacks', 100], ['vibrance', 'Vibrance', 100], ['tint', 'Tint', 100], ['hue', 'Hue', 180]];
  // Opens by itself when one of them is in use, and never shuts by itself.
  let more = $state(false);
  $effect(() => { if (rare.some(([key]) => doc.adjust[key] !== 0)) more = true; });
</script>

{#if !item.video}
  <button onclick={auto} disabled={working || item.blank}>Fix automatically</button>
  {#if editor.histogram && !item.blank}<Histogram data={editor.histogram} />{/if}
{/if}
{#snippet slider([key, name, max]: Row)}
  <Slider label={name} value={doc.adjust[key]} min={-max} {max} normal={0} onchange={(v) => set({ [key]: v })} />
{/snippet}
{#each main as [heading, rows]}
  <h3>{heading}</h3>
  {#each rows as row}{@render slider(row)}{/each}
{/each}
<details bind:open={more}>
  <summary>More</summary>
  <div class="more">{#each rare as row}{@render slider(row)}{/each}</div>
</details>

<style>
  h3 { font-size: inherit; font-weight: 600; margin: 4px 0 -6px; }
  summary { cursor: pointer; } .more { display: grid; gap: 16px; padding-top: 12px; }
</style>
