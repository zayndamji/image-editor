<script lang="ts">
  import { codes } from './codes-state.svelte';
  codes.load();
  const svg = $derived(codes.svg), made = $derived(codes.made);
</script>

<div class="stage">
  {#if svg}<img src="data:image/svg+xml;charset=utf-8,{encodeURIComponent(svg)}" alt="The code to save">
  {:else}<p class="soft">{made.note || 'The code shows here as you type.'}</p>{/if}
</div>

<style>
  .stage { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; padding: 24px; }
  img { max-width: 100%; max-height: 100%; width: 420px; height: auto; object-fit: contain; }
  p { text-align: center; }
</style>
