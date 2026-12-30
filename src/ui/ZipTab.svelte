<script lang="ts">
  import { fileSize } from '../lib/files';
  import Bar from './Bar.svelte';
  import { zipTools } from './catalog';
  import { closeZip } from './closing';
  import { withPaths } from './dropped';
  import Shell from './Shell.svelte';
  import Start from './Start.svelte';
  import ZipList from './ZipList.svelte';
  import ZipLook from './ZipLook.svelte';
  import ZipTools from './ZipTools.svelte';
  import { zips } from './zips.svelte';

  const jobs = [{ name: 'Unzip files', tool: 'extract' }, { name: 'Make a ZIP', tool: 'add' }, { name: 'Lock with a password', tool: 'password' }, { name: 'Clean up a ZIP', tool: 'clean' }, { name: 'Split it for email', tool: 'split' }, { name: 'Rename or move files in it', tool: 'arrange' }];
  let { choose }: { choose: () => void } = $props();
  let folder: HTMLInputElement;
  const zip = $derived(zips.chosen), find = (id: string) => zips.items.find((z) => z.id === id)!, percent = $derived(Math.round(zips.part * 100));
</script>

<input bind:this={folder} type="file" webkitdirectory hidden onchange={(e) => { const list = withPaths(e.currentTarget.files!); e.currentTarget.value = ''; zips.add(list); }}>
<Shell waiting={zip ? undefined : zips.tool === 'add' ? 'Choose files' : 'Open a ZIP'} label="ZIP" tools={zipTools} bind:tool={zips.tool} files={zips.items.map((z) => ({ id: z.id, name: z.name, note: `${z.size === null ? 'New' : fileSize(z.size)}${z.changed ? ', not saved' : ''}` }))} chosen={zip?.id ?? null}
  onselect={(id) => (zips.chosen = find(id))} onclose={(id) => closeZip(find(id))} more="Add files" onmore={choose} bar={zip ? bar : undefined}>
  {#snippet work()}
    {#if zip}{#key zip.id}<ZipList {zip} />{/key}
    {:else}
      <Start title="Open a ZIP, or make one" lead="Drop a ZIP to see what is in it. Drop other files or a folder to pack them into a new one." kinds="" {choose} {jobs}>
        <button class="main" onclick={choose}>Choose files</button>
        <button onclick={() => folder.click()}>Choose a folder</button>
      </Start>
    {/if}
  {/snippet}
  {#snippet notice()}{#if zips.message}<p class="message" role="status">{zips.message} <button onclick={() => (zips.message = '')}>Close</button></p>{/if}{/snippet}
  {#snippet options()}{#key zip?.id}<ZipTools {choose} />{/key}{/snippet}
</Shell>
{#if zips.look}{#key zips.look}<ZipLook look={zips.look} close={() => (zips.look = null)} />{/key}{/if}

{#snippet bar()}{#if zip}<Bar undo={() => zip.undo()} redo={() => zip.redo()} canUndo={zip.canUndo} canRedo={zip.canRedo} {about} {actions} />{/if}{/snippet}
{#snippet about()}{#if zip}
  {#if zips.busy}<div class="busy" role="status">{zips.busy}… {percent}%<progress max="1" value={zips.part} aria-label={zips.busy}></progress></div>
  {:else}
    <input class="name" type="text" aria-label="Name of the ZIP" bind:value={zip.name} spellcheck="false">
    <p class="result">{#if zip.size !== null}<b>{fileSize(zip.size)}</b>{:else}<b>New ZIP</b>{/if} <span class="soft">{zip.changed ? 'not saved' : 'saved'}{zip.state.password ? ', with a password' : zip.locked ? ', locked' : ''}</span></p>
  {/if}
{/if}{/snippet}
{#snippet actions()}{#if zip}
  {#if zips.busy}<button onclick={() => zips.stop()}>Stop</button>{/if}
  <button class="main" title={zip.locked ? 'Type its password first.' : zip.changed ? '' : 'Nothing to save yet.'} onclick={() => zips.save()} disabled={!!zips.busy || !zip.changed || zip.locked || !zip.items.length}>Save</button>
{/if}{/snippet}
