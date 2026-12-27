<script lang="ts">
  import { everyPages, parseRanges, stepTarget } from '../lib/pdf-pages';
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { tabs } from './tabs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  const choices = $derived(file?.choices ?? pdfs.next);
  const count = $derived(file?.state.pages.length ?? 0), chosen = $derived(file?.selected.size ?? 0);
  const groups = $derived(!file ? null : choices.by === 'every' ? (choices.each >= 1 ? everyPages(count, choices.each) : null) : parseRanges(choices.ranges, count));
  const mac = /Mac|iP(hone|ad)/.test(navigator.userAgent);
  const fail = (what: string) => (e: unknown) => { tabs.message = `${what} ${e instanceof Error ? e.message : ''}`; };
  async function add(input: HTMLInputElement) {
    const files = [...input.files ?? []];
    input.value = '';
    tabs.message = await pdfs.addPages(file!, files);
  }
</script>

<p class="soft" role="status">{!file ? 'Open a PDF to see its pages here.' : chosen ? `${chosen} of ${count} pages selected` : `${count} ${count === 1 ? 'page' : 'pages'}`}</p>
{#if file && chosen}
  <div class="pair">
    <button onclick={() => file.select(file.state.pages.map((p) => p.id))} disabled={chosen === count}>Select all</button>
    <button onclick={() => file.select([])}>Select none</button>
    <button onclick={() => file.turn(-90)}>Rotate left</button>
    <button onclick={() => file.turn(90)}>Rotate right</button>
    <button onclick={() => file.move(file.selected, stepTarget(file.state.pages, file.selected, -1))}>Move earlier</button>
    <button onclick={() => file.move(file.selected, stepTarget(file.state.pages, file.selected, 1))}>Move later</button>
    <button class="wide" onclick={() => file.drop(file.selected)} disabled={chosen === count}>Delete selected pages</button>
    <button class="wide" onclick={() => pdfs.saveSelected(file).catch(fail('The pages could not be saved.'))} disabled={!!pdfs.busy}>Save selected pages</button>
  </div>
  {#if chosen === count}<p class="soft">A PDF keeps at least one page.</p>{/if}
{:else}
  <p class="soft">Select pages to rotate, move, delete or save them. Click a page, or press {mac ? '⌘A' : 'Ctrl+A'} for all.</p>
  <button onclick={() => file?.select(file.state.pages.map((p) => p.id))} disabled={!file}>Select all</button>
{/if}
<p class="soft">Drag pages to reorder them. Keys: arrows move, Space selects, Alt and an arrow reorders, R rotates, Delete removes.</p>
<label class={['file', { off: !file }]}>Add pages from a PDF<input type="file" accept="application/pdf,.pdf" multiple disabled={!file} onchange={(e) => add(e.currentTarget)}></label>
<fieldset class="split">
  <legend>Split into several files</legend>
  <label class="check"><input type="radio" value="every" bind:group={choices.by}> Every few pages</label>
  <label class="check"><input type="radio" value="ranges" bind:group={choices.by}> By page numbers</label>
  {#if choices.by === 'every'}<label class="field">Pages in each file<input type="number" min="1" max={count || undefined} bind:value={choices.each}></label>
  {:else}<label class="field">Pages for each file<input type="text" bind:value={choices.ranges} placeholder="1-3, 4-6"></label>{/if}
  <button onclick={() => pdfs.split(file!, groups!).catch(fail('The file could not be split.'))} disabled={!groups || groups.length < 2 || !!pdfs.busy}>{pdfs.busy || (groups && groups.length > 1 ? `Save ${groups.length} files as zip` : 'Save as zip')}</button>
</fieldset>
{#if file && (!groups || groups.length < 2)}<p class="soft">{choices.by === 'ranges' ? 'Give page numbers for two files or more, such as 1-3, 4-6.' : 'Give fewer pages for each file than the PDF has.'}</p>{/if}
<label class="field">File name{#if file}<input type="text" bind:value={file.name} spellcheck="false">{:else}<input type="text" bind:value={choices.name} spellcheck="false">{/if}</label>
<p class="soft">Bookmarks and links between pages are not kept once pages are moved, removed or added.</p>

<style>
  .split { display: grid; gap: 8px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 12px 0; }
  .split legend { float: left; width: 100%; }
  input[type='text'], input[type='number'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  .wide { grid-column: 1 / -1; }
  .off { opacity: 0.45; cursor: default; }
</style>
