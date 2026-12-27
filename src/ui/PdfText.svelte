<script lang="ts">
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { tabs } from './tabs.svelte';
  import { texts } from './texts.svelte';
  import { baseName } from '../lib/pdf-pages';

  let { file }: { file: PdfFile | null } = $props();
  let found = $state.raw<{ state: unknown; text: string; what: string } | null>(null), copied = $state(false);
  // Text taken before an edit may show what has since been removed, so it goes.
  const shown = $derived(found && found.state === file?.state ? found : null);
  async function take(all: boolean) {
    if (!file) return;
    const state = file.state, at = Math.min(file.page, state.pages.length - 1);
    copied = false;
    try {
      const text = await pdfs.text(file, all ? state.pages.map((_, i) => i) : [at]);
      found = { state, text, what: all ? 'All pages' : `Page ${at + 1}` };
    } catch (e) { tabs.message = `The text could not be read. ${e instanceof Error ? e.message : ''}`; }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(shown!.text); copied = true; } catch { tabs.message = 'This browser would not let the text be copied. Select it and copy it.'; }
  }
  async function send() {
    tabs.message = await texts.open(new File([shown!.text], `${baseName(file!.name)}.txt`), true);
    if (!tabs.message) tabs.now = 'text';
  }
</script>

<div class="pair">
  <button onclick={() => take(false)} disabled={!file}>This page</button>
  <button onclick={() => take(true)} disabled={!file}>All pages</button>
</div>
{#if shown}
  {#if shown.text}
    <label class="field">{shown.what}<textarea rows="12" readonly value={shown.text}></textarea></label>
    <button class="main" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
    <button onclick={send}>Open in the Text tab</button>
  {:else}
    <p role="status">{shown.what} has no text to copy. A scanned page is only a picture.</p>
  {/if}
{:else}
  <p class="soft">Takes the words out of the PDF so you can copy them.</p>
{/if}

<style>
  textarea { width: 100%; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; resize: vertical; }
</style>
