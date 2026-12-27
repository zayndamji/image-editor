<script lang="ts">
  import { languageOf } from '../lib/highlight';
  import { lineAt } from '../lib/text';
  import { texts, type TextFile } from './texts.svelte';

  let { file }: { file: TextFile } = $props();
  let line = $state<number | null>(null);
  function go(e: SubmitEvent) {
    e.preventDefault();
    if (line === null) return;
    file.table = false;
    file.select(...lineAt(file.text, line));
  }
</script>

<form onsubmit={go}>
  <label class="field">Go to line<input type="number" min="1" bind:value={line}></label>
  <button>Go</button>
</form>
<label class="check"><input type="checkbox" bind:checked={texts.numbers}> Line numbers</label>
<label class="check"><input type="checkbox" bind:checked={texts.colors}> Syntax colors</label>
<p class="soft">{languageOf(file.name) ? 'Colors suit the ending of the file name.' : 'Colors need a file name ending in .json, .xml, .html, .css, .js or .md.'}</p>

<style>
  form { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: end; }
</style>
