<script lang="ts">
  import { everyPages, parseRanges, stepTarget } from '../lib/pdf-pages';
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { tabs } from './tabs.svelte';

  let { file }: { file: PdfFile } = $props();
  let by = $state<'every' | 'ranges'>('every'), each = $state(1), ranges = $state('');
  const count = $derived(file.state.pages.length), chosen = $derived(file.selected.size);
  const groups = $derived(by === 'every' ? (each >= 1 ? everyPages(count, each) : null) : parseRanges(ranges, count));
  const fail = (what: string) => (e: unknown) => { tabs.message = `${what} ${e instanceof Error ? e.message : ''}`; };
  async function add(input: HTMLInputElement) {
    const files = [...input.files ?? []];
    input.value = '';
    tabs.message = await pdfs.addPages(file, files);
  }
</script>

<p class="soft" role="status">{chosen ? `${chosen} of ${count} pages selected` : `${count} ${count === 1 ? 'page' : 'pages'}. Click pages to select them.`}</p>
<div class="pair">
  <button onclick={() => file.select(file.state.pages.map((p) => p.id))} disabled={chosen === count}>Select all</button>
  <button onclick={() => file.select([])} disabled={!chosen}>Select none</button>
  <button onclick={() => file.turn(-90)} disabled={!chosen}>Rotate left</button>
  <button onclick={() => file.turn(90)} disabled={!chosen}>Rotate right</button>
  <button onclick={() => file.move(file.selected, stepTarget(file.state.pages, file.selected, -1))} disabled={!chosen}>Move earlier</button>
  <button onclick={() => file.move(file.selected, stepTarget(file.state.pages, file.selected, 1))} disabled={!chosen}>Move later</button>
  <button class="wide" onclick={() => file.drop(file.selected)} disabled={!chosen || chosen === count}>Delete selected pages</button>
</div>
<p class="soft">Drag pages to reorder them. Keys: arrows move, Space selects, Alt and an arrow reorders, R rotates, Delete removes.</p>
<label class="file">Add pages from a PDF<input type="file" accept="application/pdf,.pdf" multiple onchange={(e) => add(e.currentTarget)}></label>
<button onclick={() => pdfs.saveSelected(file).catch(fail('The pages could not be saved.'))} disabled={!chosen || !!pdfs.busy}>Save selected pages</button>
<fieldset class="split">
  <legend>Split into several files</legend>
  <label class="check"><input type="radio" value="every" bind:group={by}> Every few pages</label>
  <label class="check"><input type="radio" value="ranges" bind:group={by}> By page numbers</label>
  {#if by === 'every'}<label class="field">Pages in each file<input type="number" min="1" max={count} bind:value={each}></label>
  {:else}<label class="field">Pages for each file<input type="text" bind:value={ranges} placeholder="1-3, 4-6"></label>{/if}
  <button onclick={() => pdfs.split(file, groups!).catch(fail('The file could not be split.'))} disabled={!groups || groups.length < 2 || !!pdfs.busy}>{pdfs.busy || (groups && groups.length > 1 ? `Save ${groups.length} files as zip` : 'Save as zip')}</button>
</fieldset>
<label class="field">File name<input type="text" bind:value={file.name} spellcheck="false"></label>
<p class="soft">Bookmarks and links between pages are not kept once pages are moved, removed or added.</p>

<style>
  .split { display: grid; gap: 8px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 12px 0; }
  .split legend { float: left; width: 100%; }
  input[type='text'], input[type='number'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  .wide { grid-column: 1 / -1; }
</style>
