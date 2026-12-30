<script lang="ts">
  import { fileSize } from '../lib/files';
  import { checkName, empties, emptyFolder, flatten, folders, junk, moveTo, nameOf, removeFrom, rename, repeats, splitUp, type ZipItem } from '../lib/zip-edit';
  import { withPaths } from './dropped';
  import { openFiles } from './open';
  import ZipUnlock from './ZipUnlock.svelte';
  import { unsummed, zips } from './zips.svelte';

  let { choose }: { choose: () => void } = $props();
  const zip = $derived(zips.subject), none = $derived(!zip.items.length), busy = $derived(!!zips.busy), files = $derived(zip.files);
  const picked = $derived(zip.picked.filter((i) => !i.folder)), some = $derived(zip.chosen.size > 0), one = $derived(zip.chosen.size === 1 ? [...zip.chosen][0] : '');
  const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'file' : 'files'}`, sum = (list: ZipItem[]) => list.reduce((n, i) => n + i.size, 0);

  let name = $state(''), fresh = $state(''), into = $state(''), typed = $state(''), seen = $state(false), own = $state(true);
  $effect(() => { name = one ? nameOf(one) : ''; });
  const wrong = $derived(one && name !== nameOf(one) ? checkName(zip.items, one, name) : ''), taken = $derived(fresh ? checkName(zip.items, `${zip.folder}\u0000`, fresh) : '');
  const every = $derived(zips.tool === 'arrange' ? folders(zip.items) : []);
  const remove = (list: ZipItem[]) => zip.change({ items: removeFrom(zip.items, new Set(list.flatMap((i) => [i.folder ? `${i.path}/` : i.path, ...(i.path.startsWith('__MACOSX/') ? ['__MACOSX/'] : [])]))) });
  const left = $derived(zips.tool === 'clean' ? junk(zip.items) : []), twice = $derived(zips.tool === 'clean' ? repeats(zip.items) : []), hollow = $derived(zips.tool === 'clean' ? empties(zip.items) : []);
  const largest = $derived(zips.tool === 'compress' ? [...files].sort((a, b) => b.packed - a.packed).slice(0, 8) : []);
  const plan = $derived(zips.tool === 'split' && zips.most > 0 ? splitUp(zip.items, zips.most * 1e6) : null);
  const others = $derived(zips.items.filter((z) => z !== zip));
  const kinds = $derived.by(() => {
    if (zips.tool !== 'details') return [];
    const by = new Map<string, { n: number; size: number }>();
    for (const i of files) { const kind = /\.([a-z0-9]{1,8})$/i.exec(nameOf(i.path))?.[1].toUpperCase() ?? 'No ending', k = by.get(kind) ?? { n: 0, size: 0 }; k.n++; k.size += i.size; by.set(kind, k); }
    return [...by].sort((a, b) => b[1].size - a[1].size);
  });
  async function openPicked() { const list = await zips.unpacked(picked); if (list.length) await openFiles(list, true, false, true); }
  function add(input: HTMLInputElement) { const list = withPaths(input.files ?? []); input.value = ''; zips.add(list); }
</script>

{#snippet found(title: string, list: ZipItem[], says: string)}
  <div class="group">
    <p><b>{title}</b><br><span class="soft">{list.length ? says : 'None found.'}</span></p>
    {#if list.length}
      <ul>{#each list.slice(0, 6) as i (i.path)}<li title={i.path}><span>{i.path}</span></li>{/each}{#if list.length > 6}<li class="soft">and {list.length - 6} more</li>{/if}</ul>
      <button onclick={() => remove(list)}>Remove {list.length === 1 ? 'it' : `all ${list.length}`}</button>
    {/if}
  </div>
{/snippet}

{#if zip.locked}<ZipUnlock {zip} />
{:else if zips.tool === 'extract'}
  <p>{none ? 'Files are saved from the ZIP with one click, or opened here to edit.' : some ? `${count(picked.length)} chosen, ${fileSize(sum(picked))}.` : `Everything in it, ${fileSize(sum(files))}. Choose lines in the list to take only those.`}</p>
  {#if !zips.toFolder}<p class="soft">This browser can’t save into a folder, so files are saved one after another, without their folders. It may ask once whether that is allowed.</p>{/if}
  <button onclick={openPicked} disabled={busy || !picked.length || picked.length > 200}>{some ? 'Open in the editor' : 'Open all in the editor'}</button>
  <p class="soft">Each opens in the tab for its kind: photos in Photos, songs in Audio.</p>
  {#if some}<button onclick={() => zips.saveAs(zip.picked, one ? nameOf(one).replace(/(.)\.[^.]+$/, '$1') : `${zip.stem}-part`)} disabled={busy}>Save as a ZIP of {picked.length === 1 ? 'its' : 'their'} own</button>{/if}
  <div class="apply"><button class="main wide" onclick={() => zips.extract(zip.picked)} disabled={busy || !picked.length}>{picked.length === 1 ? 'Save the file' : `Save ${some ? '' : 'all '}${picked.length ? `${picked.length.toLocaleString()} ` : ''}files${zips.toFolder ? '…' : ''}`}</button></div>
{:else if zips.tool === 'add'}
  <p>{none ? 'Choose files or a folder to make a ZIP of them.' : zip.folder ? `They go into the folder “${nameOf(zip.folder)}”, which is on screen.` : 'They go to the top of the ZIP. Open a folder in the list to add them there.'} You can also drop them on the list.</p>
  <label class="file">Choose files<input type="file" multiple disabled={busy} onchange={(e) => add(e.currentTarget)}></label>
  <label class="file">Choose a folder<input type="file" webkitdirectory disabled={busy} onchange={(e) => add(e.currentTarget)}></label>
  <label class="field">If a name is already there<select bind:value={zips.clash}><option value="replace">Replace the old file</option><option value="both">Keep both, with a number</option></select></label>
{:else if zips.tool === 'arrange'}
  {#if none}<p class="soft">Rename, move or remove files and folders of an open ZIP.</p>{:else if !some}<p class="soft">Choose files or folders in the list to rename, move or remove them.</p>{/if}
  <form class="group first" onsubmit={(e) => { e.preventDefault(); if (one && !wrong && name !== nameOf(one)) { const at = one; zip.change({ items: rename(zip.items, at, name) }); } }}>
    <label class="field">{some && !one ? 'Name (choose only one)' : 'Name'}<input type="text" bind:value={name} disabled={!one} spellcheck="false"></label>
    {#if wrong}<p role="alert">{wrong}</p>{/if}
    <button disabled={!one || !!wrong || name === nameOf(one)}>Rename</button>
  </form>
  <div class="group">
    <label class="field">Move to<select bind:value={into} disabled={!some}><option value="">The top of the ZIP</option>{#each every as f (f)}<option value={f} disabled={[...zip.chosen].some((k) => k.endsWith('/') && f.startsWith(k))}>{f.slice(0, -1)}</option>{/each}</select></label>
    <button disabled={!some} onclick={() => { const next = moveTo(zip.items, zip.chosen, into); if (next !== zip.items) zip.change({ items: next }); }}>Move</button>
    <button disabled={!some} onclick={() => zip.change({ items: removeFrom(zip.items, zip.chosen) })}>Remove from the ZIP</button>
  </div>
  <form class="group" onsubmit={(e) => { e.preventDefault(); if (fresh.trim() && !taken) { zip.change({ items: emptyFolder(zip.items, zip.folder, fresh) }); fresh = ''; } }}>
    <label class="field">New folder<input type="text" bind:value={fresh} disabled={none} placeholder="Its name" spellcheck="false"></label>
    {#if taken}<p role="alert">{taken}</p>{/if}
    <button disabled={!fresh.trim() || !!taken}>Make the folder</button>
  </form>
  <div class="group"><button disabled={!folders(zip.items).length} onclick={() => zip.change({ items: flatten(zip.items) })}>Take all files out of their folders</button></div>
{:else if zips.tool === 'clean'}
  {#if none}<p class="soft">Finds what nobody needs in a ZIP: hidden files of Macs and Windows, repeated files and empty folders.</p>
  {:else}
    {@render found('Left by Macs and Windows', left, `${count(left.length)} such as .DS_Store, which only their own computer uses.`)}
    {@render found('Repeated files', twice, `${count(twice.length)} with the same contents as another, ${fileSize(sum(twice))}. The first of each stays.`)}
    {#if unsummed(zip)}<button onclick={() => zips.sum(zip)} disabled={busy}>Compare the added files too</button>{/if}
    {@render found('Empty folders', hollow, `${hollow.length} ${hollow.length === 1 ? 'folder' : 'folders'} with no files.`)}
  {/if}
{:else if zips.tool === 'compress'}
  <fieldset class="keep"><legend>When saved</legend>
    {#each [['keep', 'Leave what is packed as it is'], ['small', 'Pack everything as small as possible'], ['none', 'Don’t pack, which is fast but larger']] as const as [id, says]}
      <label class="check"><input type="radio" name="level" checked={zip.state.level === id} onchange={() => zip.change({ level: id })}> {says}</label>{/each}
  </fieldset>
  <p class="soft">Texts and documents shrink a lot. Photos, videos and music hardly do, because they are packed already. To make those smaller, open them in the editor and compress them there.</p>
  {#if largest.length}<div class="group"><p><b>What takes the most space</b></p>
    <ul>{#each largest as i (i.path)}<li title={i.path}><button class="plain" onclick={() => { zip.query = ''; zip.folder = i.path.replace(/[^/]*$/, ''); zip.chosen = new Set([i.path]); }}>{nameOf(i.path)}</button><span class="soft">{fileSize(i.packed)}</span></li>{/each}</ul></div>{/if}
{:else if zips.tool === 'password'}
  {#if zip.state.password}<p><b>It has a password.</b> The saved ZIP can only be opened with it.</p><button onclick={() => zip.change({ password: '' })}>Remove the password</button>{/if}
  <form class={['group', { first: !zip.state.password }]} onsubmit={(e) => { e.preventDefault(); if (typed) { zip.change({ password: typed }); typed = ''; } }}>
    <label class="field">{zip.state.password ? 'New password' : 'Password'}<input type={seen ? 'text' : 'password'} autocomplete="new-password" bind:value={typed}></label>
    <label class="check"><input type="checkbox" bind:checked={seen}> Show the password</label>
    <button disabled={!typed || none}>{zip.state.password ? 'Change the password' : 'Set the password'}</button>
  </form>
  <p class="soft">Locked with AES-256. Without the password nobody can open the files, and it can’t be recovered. The names of the files stay readable.</p>
  <p class="soft">Some built-in unzip programs can’t open this kind of lock. 7-Zip and this page can.</p>
{:else if zips.tool === 'split'}
  <label class="field">Largest size of each, in MB<input type="number" min="0.1" step="any" bind:value={zips.most}></label>
  <div class="sizes">{#each [[10, 'Discord'], [25, 'Email'], [100, '100 MB']] as const as [mb, says]}<button aria-pressed={zips.most === mb} onclick={() => (zips.most = mb)}>{says}</button>{/each}</div>
  <p class="soft">Each one is a whole ZIP that opens by itself.</p>
  {#if plan && !none}
    <p>{plan.parts.length === 1 ? 'It fits into one ZIP of this size already.' : `This makes ${plan.parts.length} ZIPs.`}</p>
    {#if plan.large.length}<p role="alert">{plan.large.length === 1 ? `${nameOf(plan.large[0].path)} is larger than that by itself, so its ZIP will be too.` : `${plan.large.length} files are larger than that by themselves, so their ZIPs will be too.`}</p>{/if}
  {/if}
  <div class="apply"><button class="main wide" disabled={busy || !plan || plan.parts.length < 2} onclick={() => zips.saveParts(zip, zips.most * 1e6)}>{plan && plan.parts.length > 1 ? `Save ${plan.parts.length} ZIPs` : 'Save the ZIPs'}</button></div>
{:else if zips.tool === 'join'}
  {#if others.length && !none}
    <p>Puts all files of another open ZIP into this one.</p>
    <label class="check"><input type="checkbox" bind:checked={own}> In a folder of its own</label>
    {#each others as o (o.id)}<button disabled={o.locked} onclick={() => zips.join(zip, o, own)}>{o.locked ? `${o.name} is locked` : `Add ${o.name}`}</button>{/each}
  {:else}<p>Open two or more ZIPs to put them together.</p>{#if !none}<button onclick={choose}>Open another ZIP</button>{/if}{/if}
{:else}
  {#if none}<p class="soft">Counts the files of an open ZIP and tests that none is damaged.</p>{:else}
    <dl><dt>Files</dt><dd>{files.length.toLocaleString()}</dd><dt>Folders</dt><dd>{folders(zip.items).length.toLocaleString()}</dd><dt>Unpacked</dt><dd>{fileSize(sum(files))}</dd>
      {#if zip.size !== null}<dt>ZIP file</dt><dd>{fileSize(zip.size)}</dd>{/if}</dl>
    <div class="group"><p><b>Kinds of file</b></p><dl>{#each kinds.slice(0, 10) as [kind, k] (kind)}<dt>{kind} <span class="soft">× {k.n.toLocaleString()}</span></dt><dd>{fileSize(k.size)}</dd>{/each}</dl></div>
  {/if}
  <button onclick={() => zips.check(zip)} disabled={busy || none}>Check that all files are whole</button>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; } li { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; } li > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } li .soft { flex: none; font-variant-numeric: tabular-nums; }
  .plain { border: 0; background: none; padding: 0; text-align: left; } .plain:hover { text-decoration: underline; text-underline-offset: 3px; }
  .sizes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; margin: 0; } dt { color: var(--text); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
</style>
