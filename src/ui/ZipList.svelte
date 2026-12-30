<script lang="ts">
  import Archive from '@lucide/svelte/icons/file-archive';
  import AudioIcon from '@lucide/svelte/icons/file-music';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import FileIcon from '@lucide/svelte/icons/file';
  import Folder from '@lucide/svelte/icons/folder';
  import ImageIcon from '@lucide/svelte/icons/file-image';
  import Lock from '@lucide/svelte/icons/lock';
  import TextIcon from '@lucide/svelte/icons/file-text';
  import VideoIcon from '@lucide/svelte/icons/film';
  import { fileSize } from '../lib/files';
  import { folderOf, removeFrom, rowsIn, search, type Row } from '../lib/zip-edit';
  import { arrive } from './motion';
  import { elsewhere } from './keys';
  import { zips, type ZipFile } from './zips.svelte';

  /** What is in the ZIP, one folder at a time. Names open, and the rest of a line chooses it. */
  let { zip }: { zip: ZipFile } = $props();
  const step = 300;
  let most = $state(step), last = -1, list = $state<HTMLElement>();
  const query = $derived(zip.query.trim()), rows = $derived(query ? search(zip.items, query) : rowsIn(zip.items, zip.folder)), shown = $derived(rows.slice(0, most));
  const crumbs = $derived(zip.folder.split('/').filter(Boolean).map((name, i, all) => ({ name, key: `${all.slice(0, i + 1).join('/')}/` })));
  const files = $derived(zip.files.length), chosen = $derived(zip.chosen.size ? zip.picked.filter((i) => !i.folder) : []), all = $derived(rows.length > 0 && rows.every((r) => zip.chosen.has(r.key)));
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const icons: [RegExp, typeof FileIcon][] = [[/\.(jpe?g|png|webp|avif|gif|bmp|ico|hei[cf]|tiff?|jxl|svg|psd|cr[23]|nef|arw|dng)$/i, ImageIcon], [/\.(mp4|mov|m4v|mkv|webm|avi|wmv|flv|mpe?g|3gp)$/i, VideoIcon], [/\.(mp3|m4a|aac|ogg|opus|flac|wav|wma)$/i, AudioIcon], [/\.(zip|cbz|rar|7z|gz|tar)$/i, Archive], [/\.(txt|md|csv|json|xml|html?|srt|vtt|log|pdf|docx?|rtf)$/i, TextIcon]];
  const iconOf = (r: Row) => (r.folder ? Folder : icons.find(([kind]) => kind.test(r.name))?.[1] ?? FileIcon);

  function enter(folder: string) {
    const deeper = folder.length > zip.folder.length;
    zip.folder = folder;
    zip.query = '';
    most = step;
    last = -1;
    arrive(list, deeper ? 10 : -10, 0);
    list?.parentElement?.scrollTo(0, 0);
  }
  function choose(at: number, range: boolean) {
    const next = new Set(zip.chosen), on = !next.has(rows[at].key), from = range && last >= 0 ? last : at;
    for (let i = Math.min(from, at); i <= Math.max(from, at); i++) if (on) next.add(rows[i].key); else next.delete(rows[i].key);
    last = at;
    zip.chosen = next;
  }
  const chooseAll = () => { zip.chosen = all ? new Set() : new Set(rows.map((r) => r.key)); };
  function keys(e: KeyboardEvent) {
    if (elsewhere(e) || document.querySelector('dialog[open]')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && zip.chosen.size) { e.preventDefault(); zip.change({ items: removeFrom(zip.items, zip.chosen) }); }
    if (e.key === 'Escape' && zip.chosen.size) zip.chosen = new Set();
  }
  /** Arrows go from name to name. */
  function walk(e: KeyboardEvent) {
    const names = [...list!.querySelectorAll<HTMLElement>('.name')], at = names.indexOf(e.target as HTMLElement), to = ({ ArrowDown: at + 1, ArrowUp: at - 1 } as Record<string, number>)[e.key];
    if (at < 0) return;
    if (to !== undefined) { e.preventDefault(); names[to]?.focus(); }
    else if (e.key === 'ArrowLeft' && zip.folder) { e.preventDefault(); enter(folderOf(zip.folder)); }
  }
</script>

<svelte:window onkeydown={keys} />
<div class="top">
  <nav aria-label="Folders">
    <button class="crumb" disabled={!zip.folder && !query} onclick={() => enter('')}>All files</button>
    {#if query}<ChevronRight size={14} /><span>Found {rows.length}</span>{:else}{#each crumbs as c, i (c.key)}<ChevronRight size={14} /><button class="crumb" disabled={i === crumbs.length - 1} onclick={() => enter(c.key)}>{c.name}</button>{/each}{/if}
  </nav>
  {#if files > 8}<input type="search" placeholder="Find a file" aria-label="Find a file" bind:value={zip.query} oninput={() => { most = step; last = -1; }}>{/if}
</div>
<div class="scroll">
  {#if rows.length}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <table onkeydown={walk}>
      <thead><tr>
        <th class="tick"><input type="checkbox" aria-label="Choose all" checked={all} indeterminate={!all && zip.chosen.size > 0} onchange={chooseAll}></th>
        <th>Name</th><th class="number">Size</th><th class="number packed">In the ZIP</th><th class="date">Date</th>
      </tr></thead>
      <tbody bind:this={list}>
        {#each shown as r, i (r.key)}
          {const Icon = $derived(iconOf(r))}
          <!-- svelte-ignore a11y_click_events_have_key_events (the box in the line takes the keys) -->
          <tr class={{ on: zip.chosen.has(r.key) }} onclick={(e) => { if (!(e.target as Element).closest('button, input')) choose(i, e.shiftKey); }}>
            <td class="tick"><input type="checkbox" aria-label="Choose {r.name}" checked={zip.chosen.has(r.key)} onclick={(e) => choose(i, e.shiftKey)}></td>
            <td><button class="name" title={r.folder ? 'Open the folder' : 'Look at it'} disabled={!r.folder && (zip.locked && r.item!.locked)} onclick={() => { if (r.folder) enter(r.key); else void zips.show(r.item!); }}><Icon size={18} strokeWidth={1.6} /><span>{r.name}{#if r.item?.odd}<small>Its path was unusual, so it is cleaned up.</small>{/if}</span>{#if r.item?.locked && zip.locked}<Lock size={14} aria-label="Locked" />{/if}</button></td>
            <td class="number">{r.folder ? `${r.files} ${r.files === 1 ? 'file' : 'files'}` : fileSize(r.size)}</td>
            <td class="number packed">{r.folder ? fileSize(r.packed) : r.item!.from && 'file' in (r.item!.from as object) ? 'new' : fileSize(r.packed)}</td>
            <td class="date">{r.date ? date.format(r.date) : ''}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if rows.length > most}<p><button onclick={() => (most += step)}>Show more of {rows.length.toLocaleString()}</button></p>{/if}
  {:else}
    <p class="none">{query ? 'No file matches.' : zip.folder ? 'This folder is empty.' : 'This ZIP is empty. Drop files or folders here to add them.'}</p>
  {/if}
</div>
<div class="foot">
  {#if zip.chosen.size}
    <span role="status">{chosen.length.toLocaleString()} of {files.toLocaleString()} {files === 1 ? 'file' : 'files'} chosen, {fileSize(chosen.reduce((n, i) => n + i.size, 0))}</span>
    <button onclick={() => (zip.chosen = new Set())}>Choose none</button>
    <button onclick={() => zip.change({ items: removeFrom(zip.items, zip.chosen) })}>Remove</button>
  {:else}<span class="soft">{files.toLocaleString()} {files === 1 ? 'file' : 'files'}, {fileSize(zip.files.reduce((n, i) => n + i.size, 0))} unpacked</span>{/if}
</div>

<style>
  .top { display: flex; align-items: center; gap: 12px; min-height: 45px; padding: 5px 12px; background: var(--panel); border-bottom: 1px solid var(--line); }
  nav { flex: 1; min-width: 0; display: flex; align-items: center; gap: 2px; overflow-x: auto; scrollbar-width: none; white-space: nowrap; } nav :global(svg) { flex: none; color: var(--soft); } nav span { padding: 0 6px; }
  .crumb { border-color: transparent; background: none; padding: 4px 6px; } .crumb:hover:not(:disabled) { background: var(--hover); border-color: transparent; } .crumb:disabled { opacity: 1; font-weight: 600; }
  input[type='search'] { flex: 0 1 240px; }
  .scroll { flex: 1; min-height: 0; overflow: auto; background: var(--field); }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; z-index: 1; background: var(--field); text-align: left; font-weight: 400; font-size: 13px; color: var(--soft); padding: 7px 12px 6px; box-shadow: inset 0 -1px 0 var(--line); }
  td { padding: 0 12px; height: 38px; border-bottom: 1px solid var(--rule); } tbody tr { cursor: default; transition: background-color var(--quick); } tbody tr:hover { background: var(--hover); } tr.on, tbody tr.on:hover { background: color-mix(in srgb, var(--accent) 13%, var(--field)); }
  .tick { width: 42px; padding-right: 0; } .tick input { display: block; width: 15px; height: 15px; margin: 0; } th:nth-child(2), td:nth-child(2) { padding-left: 6px; }
  .number { width: 96px; text-align: right; white-space: nowrap; } .packed { width: 100px; } .date { width: 128px; white-space: nowrap; } td.number, td.date { color: var(--soft); }
  .name { display: inline-flex; align-items: center; gap: 10px; max-width: 100%; border: 0; border-radius: 3px; background: none; padding: 6px; text-align: left; } .name:disabled { opacity: 1; } .name :global(svg) { flex: none; color: var(--soft); } .name span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .name:hover:not(:disabled) span { text-decoration: underline; text-underline-offset: 3px; }
  small { display: block; color: var(--soft); } .none { margin: 0; padding: 48px 24px; text-align: center; color: var(--soft); } p { margin: 12px; }
  .foot { display: flex; align-items: center; gap: 8px; min-height: 45px; padding: 5px 12px; background: var(--panel); border-top: 1px solid var(--line); } .foot span { flex: 1; min-width: 0; }
  @media (max-width: 1240px) { .packed { display: none; } }
  @media (max-width: 620px) { .date { display: none; } .number { width: 82px; } .top { flex-wrap: wrap; } input[type='search'] { flex: 1 1 140px; } td { height: 46px; } .tick { width: 38px; } .tick input { width: 20px; height: 20px; } }
</style>
