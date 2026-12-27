<script lang="ts">
  import type { Doc } from '../lib/doc';
  import AreaOptions from './AreaOptions.svelte';
  import { editor, type Item } from './store.svelte';
  import type { ToolId } from './tools';

  let { item, doc }: { item: Item; doc: Doc } = $props();
  function go(tool: ToolId) { editor.apply(); editor.tool = tool; }
</script>

<p class="soft">Color, looks, blur and sharpen then change only the selected part, including changes already made. What is darkened is left alone.</p>
<AreaOptions {item} value={doc.area} onchange={(area, label) => editor.edit(`area-${label}`, (d) => ({ ...d, area }))} />
{#if doc.area}
  <fieldset><legend>Apply, then</legend>
    <button onclick={() => go('adjust')}>Change its colors</button>
    <button onclick={() => go('effects')}>Blur or sharpen it</button>
    <button onclick={() => go('looks')}>Give it a look</button>
  </fieldset>
{/if}

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; } p { margin: 0; }
</style>
