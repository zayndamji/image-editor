<script lang="ts">
  import { render } from '../engine/render';
  import { still } from '../engine/source';
  import { defaultDoc, type Doc } from '../lib/doc';
  import type { Item } from './store.svelte';

  /** The picture without its edits, cut and turned the same way, so the two line up. */
  let { item, doc }: { item: Item; doc: Doc } = $props();
  let canvas = $state<HTMLCanvasElement>();
  const shape = $derived(JSON.stringify(doc.shape));
  $effect(() => {
    const only = { ...defaultDoc, shape: JSON.parse(shape) as Doc['shape'] }, to = canvas;
    let live = true;
    void still(item, defaultDoc).then((picture) => {
      if (live && to) {
        const made = render(picture, only, 1600).canvas;
        to.width = made.width;
        to.height = made.height;
        to.getContext('2d')!.drawImage(made, 0, 0);
      }
      picture.bitmap.close();
    });
    return () => { live = false; };
  });
</script>

<canvas bind:this={canvas} aria-label="Original picture"></canvas>

<style>canvas { display: block; width: 100%; height: 100%; }</style>
