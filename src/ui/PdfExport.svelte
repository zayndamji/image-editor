<script lang="ts">
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { tabs } from './tabs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  const count = $derived(file?.state.pages.length ?? 0), one = $derived(pdfs.picture.which === 'one');
  const many = $derived(pdfs.picture.which === 'selected' ? (file?.selected.size ?? 0) > 1 : !one && count > 1);
  // With nothing selected any more, "Selected pages" means nothing.
  $effect.pre(() => { if (pdfs.picture.which === 'selected' && !file?.selected.size) pdfs.picture.which = 'all'; });
  async function run() {
    try { await pdfs.savePictures(file!); } catch (e) { tabs.message = `The pictures could not be made. ${e instanceof Error ? e.message : ''}`; }
  }
</script>

<label class="field">Picture format<select bind:value={pdfs.picture.type}><option value="png">PNG</option><option value="jpeg">JPG</option></select></label>
<label class="field">Resolution<select bind:value={() => pdfs.picture.dpi, (v: number) => (pdfs.picture.dpi = +v)}>
  <option value={72}>72 per inch, for screens</option><option value={150}>150 per inch</option><option value={300}>300 per inch, for print</option></select></label>
<fieldset>
  <legend>Which pages</legend>
  <label class="check"><input type="radio" value="all" bind:group={pdfs.picture.which}> All pages</label>
  <label class="check"><input type="radio" value="one" bind:group={pdfs.picture.which}> One page</label>
  {#if file?.selected.size}<label class="check"><input type="radio" value="selected" bind:group={pdfs.picture.which}> Selected pages ({file.selected.size})</label>{/if}
</fieldset>
{#if one}<label class="field">Page number<input type="number" min="1" max={count || undefined} bind:value={pdfs.picture.page}></label>{/if}
<button class="main" onclick={run} disabled={!file || !!pdfs.busy || (one && !(pdfs.picture.page >= 1 && pdfs.picture.page <= count))}>{pdfs.busy || (many ? 'Save all as zip' : 'Save picture')}</button>
{#if file && one && !(pdfs.picture.page >= 1 && pdfs.picture.page <= count)}<p class="soft">Give a page from 1 to {count}.</p>{/if}

<style>input[type='number'] { width: 100%; }</style>
