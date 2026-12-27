<script lang="ts">
  import { comparing, PdfComparison } from './pdf-compare.svelte';
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { untrack } from 'svelte';

  let { file, choose }: { file: PdfFile | null; choose: () => void } = $props();
  const others = $derived(pdfs.items.filter((i) => i !== file));
  let picked = $state('');
  const other = $derived(others.find((i) => i.id === picked) ?? others[0]);
  const c = $derived(comparing.now);
  // Starts over when either file is changed.
  $effect(() => {
    const from = file, to = other;
    if (!to || !from) return;
    void from.state; void to.state;
    const made = untrack(() => { const m = new PdfComparison(from, to); m.how = comparing.how; return m; });
    comparing.now = made;
    return () => { made.close(); if (comparing.now === made) comparing.now = null; };
  });
</script>

{#if !file}
  <label class="field">Compare with<select disabled><option>Open two PDFs</option></select></label>
  <fieldset><legend>Show</legend>
    <label class="check"><input type="radio" name="compare" checked={comparing.how === 'words'} onchange={() => (comparing.how = 'words')}> Changed words</label>
    <label class="check"><input type="radio" name="compare" checked={comparing.how === 'pages'} onchange={() => (comparing.how = 'pages')}> How the pages look</label>
  </fieldset>
{:else if !other}
  <p>Open the other PDF too, such as an older version of this one.</p>
  <button class="main" onclick={choose}>Add files</button>
{:else}
  <label class="field">Compare {file.name} with
    <select value={other.id} onchange={(e) => (picked = e.currentTarget.value)}>{#each others as o (o.id)}<option value={o.id}>{o.name}</option>{/each}</select></label>
  {#if c}
    <fieldset><legend>Show</legend>
      <label class="check"><input type="radio" name="compare" checked={c.how === 'words'} disabled={c.wordless} onchange={() => (comparing.how = c.how = 'words')}> Changed words</label>
      <label class="check"><input type="radio" name="compare" checked={c.how === 'pages'} onchange={() => (comparing.how = c.how = 'pages')}> How the pages look</label>
    </fieldset>
    {#if c.wordless}<p class="soft">These have no words to compare, as with scanned pages.</p>{/if}
    {#if c.error}<p role="alert">{c.error}</p>
    {:else if c.how === 'pages'}
      <p role="status">{c.checked < c.pages || !c.pages ? `Looking at page ${c.checked + 1} of ${c.pages || '…'}` : c.differ.length ? `${c.differ.length} of ${c.pages} ${c.pages === 1 ? 'page' : 'pages'} ${c.differ.length === 1 ? 'looks' : 'look'} different.` : 'All pages look the same.'}</p>
      {#if c.differ.length}
        <div class="pages">{#each c.differ as p}<button aria-pressed={c.page === p} aria-label="Page {p + 1}" onclick={() => (c.page = p)}>{p + 1}</button>{/each}</div>
      {/if}
      <p class="soft">Red is only in {file.name}, green only in {other.name}.</p>
    {:else}
      {#if c.words && c.words[0] === c.words[1] && c.pages && c.checked === c.pages && c.differ.length}<p role="status">The words are the same, but {c.differ.length} {c.differ.length === 1 ? 'page looks' : 'pages look'} different.</p>{/if}
      <p class="soft">Only the words are compared here. Pictures, lines and fonts are not. A scanned page has no words.</p>{/if}
  {/if}
{/if}

<style>
  p { margin: 0; } .pages { display: flex; flex-wrap: wrap; gap: 6px; max-height: 40vh; overflow: auto; } .pages button { min-width: 44px; padding-inline: 6px; }
</style>
