<script lang="ts">
  import type { Clean } from '../lib/pdf-state';
  import { pdfs, type PdfFile } from './pdfs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  const page = $derived(file?.state.pages[Math.min(file.page, file.state.pages.length - 1)]);
  const here = $derived((file?.state.covers ?? []).filter((c) => c.page === page?.id));
  const covered = $derived(file ? file.state.pages.filter((p) => file.state.covers?.some((c) => c.page === p.id)).length : 0);
  const clean = $derived(file ? file.state.clean ?? { metadata: false, attachments: false, scripts: false } : pdfs.next.clean);
  function set(key: keyof Clean, on: boolean) {
    if (file) file.change({ clean: { ...clean, [key]: on } }); else pdfs.next.clean = { ...clean, [key]: on };
  }
  const kinds: [keyof Clean, string][] = [['metadata', 'Title, author, camera details and other metadata'], ['attachments', 'Attached files'], ['scripts', 'Scripts and actions']];
  function add() {
    if (!file) return;
    const [w, h] = file.shown.size;
    file.addCover(w * 0.25, h * 0.45, w * 0.75, h * 0.55);
  }
</script>

<p class="soft">Drag over what has to go. A page with a box is saved as a picture, so what is under the box is removed from the file, not just covered. Its text can no longer be selected.</p>
<button onclick={add} disabled={!file}>Add a box in the middle</button>
{#if here.length}
  <ul aria-label="Boxes on this page">
    {#each here as c, i (c.id)}<li><span>Box {i + 1}</span><button onclick={() => file!.removeCover(c.id)} aria-label="Remove box {i + 1}">Remove</button></li>{/each}
  </ul>
  <p class="soft">With the keyboard, Tab to a box. Arrows move it, Shift and arrows resize it, Delete removes it.</p>
{/if}
{#if covered}
  <p role="status">{covered} {covered === 1 ? 'page becomes a picture' : 'pages become pictures'}. Links, comments, bookmarks, form boxes, metadata, attachments and scripts are removed from the whole file. Words that also appear elsewhere stay there.</p>
{:else}
  <fieldset>
    <legend>Also remove when saving</legend>
    {#each kinds as [key, name]}
      <label class="check"><input type="checkbox" checked={clean[key]} onchange={(e) => set(key, e.currentTarget.checked)}> {name}</label>
    {/each}
  </fieldset>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  li { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); }
  fieldset { display: grid; gap: 6px; }
</style>
