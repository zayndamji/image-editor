<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { Item } from './store.svelte';
  import { svg } from './svg.svelte';

  let { item }: { item: Item } = $props();
  // Recreated for another file, so reading it once is right.
  untrack(() => void svg.open(item.id, item.original));
  let url = $state('');
  // Shown as a picture, where nothing in it can run or load anything.
  $effect(() => {
    if (!svg.made) return void (url = '');
    const made = URL.createObjectURL(new Blob([svg.made.text], { type: 'image/svg+xml' }));
    url = made;
    return () => URL.revokeObjectURL(made);
  });
  onDestroy(() => svg.close());
</script>

<div class="stage">
  {#if url}<img src={url} alt="The SVG as it will be saved">
  {:else}<p role={svg.note ? 'alert' : 'status'}>{svg.note || 'Reading…'}</p>{/if}
</div>

<style>
  .stage { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; padding: 24px; }
  img { width: 100%; height: 100%; object-fit: contain; background: var(--checks); }
</style>
