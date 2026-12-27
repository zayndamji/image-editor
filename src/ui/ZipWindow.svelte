<script lang="ts">
  import { fileSize } from '../lib/files';
  import type { ZipEntry } from '../lib/zip';
  import { openFiles } from './open';
  import { download } from './store.svelte';
  import { zips } from './zips.svelte';

  const step = 300;
  let query = $state(''), most = $state(step), busy = $state<ZipEntry | null>(null), note = $state('');
  const found = $derived(zips.entries.filter((e) => e.path.toLowerCase().includes(query.trim().toLowerCase())));
  $effect(() => { void zips.file; query = ''; note = ''; most = step; });
  async function run(entry: ZipEntry, job: (file: File) => void) {
    busy = entry;
    note = '';
    const of = zips.file;
    try {
      const file = await zips.take(entry);
      if (zips.file === of) job(file);
    } catch (e) { note = `${entry.path}: ${(e as Error).message}`; }
    busy = null;
  }
  const show = (e: ZipEntry) => run(e, (file) => { zips.shown = false; void openFiles([file], true); });
  const save = (e: ZipEntry) => run(e, (file) => {
    const url = URL.createObjectURL(file);
    download(url, file.name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
</script>

{#if zips.shown && zips.file}
  <dialog aria-label="Files in the ZIP" {@attach (d) => { d.showModal(); }} onclose={() => (zips.shown = false)}>
    <header>
      <div><h2>{zips.file.name}</h2><p class="soft">{zips.summary}</p></div>
      <button onclick={() => (zips.shown = false)}>Close</button>
    </header>
    {#if zips.entries.length > 8}<input type="search" placeholder="Find a file" aria-label="Find a file" bind:value={query} oninput={() => (most = step)}>{/if}
    {#if note}<p role="alert">{note}</p>{/if}
    <ul>
      {#each found.slice(0, most) as e}
        <li>
          <span class="name">{e.path}{#if e.odd}<small>Its path was unusual, so it is shown cleaned up.</small>{/if}{#if e.encrypted}<small>Locked with a password.</small>{/if}</span>
          <span class="soft size">{fileSize(e.size)}</span>
          <button onclick={() => show(e)} disabled={!!busy || e.encrypted} aria-label="Open {e.path}">{busy === e ? '…' : 'Open'}</button>
          <button onclick={() => save(e)} disabled={!!busy || e.encrypted} aria-label="Save {e.path}">Save</button>
        </li>
      {:else}<li class="soft">{zips.entries.length ? 'No file matches.' : 'This ZIP has no files in it.'}</li>{/each}
    </ul>
    {#if found.length > most}<button onclick={() => (most += step)}>Show more of {found.length}</button>{/if}
  </dialog>
{/if}

<style>
  dialog { width: min(720px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); padding: 0 16px 16px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); }
  dialog::backdrop { background: rgb(0 0 0 / 0.45); }
  header { display: flex; justify-content: space-between; align-items: center; gap: 12px; position: sticky; top: 0; background: var(--panel); padding: 14px 0 10px; border-bottom: 1px solid var(--line); }
  header div { min-width: 0; } h2 { font-size: 16px; margin: 0; overflow-wrap: anywhere; } p { margin: 0; }
  input { width: 100%; margin-top: 12px; } p[role='alert'] { margin-top: 10px; }
  ul { list-style: none; margin: 0 0 8px; padding: 0; }
  li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; gap: 6px 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--rule); }
  .name { overflow-wrap: anywhere; } small { display: block; color: var(--soft); } .size { font-variant-numeric: tabular-nums; white-space: nowrap; }
  @media (max-width: 500px) { li { grid-template-columns: minmax(0, 1fr) auto auto; } .name { grid-column: 1 / -1; } }
</style>
