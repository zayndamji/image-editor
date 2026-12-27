<script lang="ts">
  import { editor } from './store.svelte';
</script>

<p>Only the selected area changes.</p>
<p class="row"><button onclick={() => (editor.tool = 'area')}>Change the area</button> <button onclick={() => editor.edit('area-remove', (d) => ({ ...d, area: null }))}>Use the whole image</button></p>

<style>
  p { margin: 0; } .row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: -8px; }
</style>
