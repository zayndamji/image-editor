<script lang="ts">
  import { decodeText } from '../lib/text';
  import { fileSize } from '../lib/files';
  import { openFiles } from './open';
  import { unloads } from './player.svelte';
  import { download } from './store.svelte';
  import type { Look } from './zips.svelte';

  /** Shows one file of a ZIP before anything is done with it. */
  let { look, close }: { look: Look; close: () => void } = $props();
  const most = 200_000;
  let url = $state(''), failed = $state(false), text = $state<string | null>(null);
  $effect(() => {
    const made = URL.createObjectURL(look.file);
    url = made;
    return () => URL.revokeObjectURL(made);
  });
  async function read(file: File) { text = decodeText(new Uint8Array(await file.slice(0, most).arrayBuffer()))?.text ?? null; }
  $effect(() => { if (look.kind === 'other') void read(look.file); });
  const open = () => { const { file } = look; close(); void openFiles([file], true, false, true); };
</script>

<dialog aria-label={look.file.name} {@attach (d) => { d.showModal(); }} onclose={close} onclick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
  <div class="inside">
    <header>
      <div><h2>{look.file.name}</h2><p class="soft">{fileSize(look.file.size)}</p></div>
      <button onclick={() => download(url, look.file.name)}>Save</button>
      <button onclick={open}>Open in the editor</button>
      <button onclick={(e) => e.currentTarget.closest('dialog')!.close()}>Close</button>
    </header>
    <div class="view">
      {#if failed}<p class="none">This browser can’t show it here. Open it in the editor, or save it.</p>
      {:else if look.kind === 'picture'}<img src={url || undefined} alt="" onerror={() => (failed = true)}>
      {:else if look.kind === 'video'}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video src={url || undefined} controls {@attach unloads} onerror={() => { if (url) failed = true; }}></video>
      {:else if look.kind === 'audio'}<audio src={url || undefined} controls {@attach unloads} onerror={() => { if (url) failed = true; }}></audio>
      {:else if text !== null}<pre>{text}</pre>{#if look.file.size > most}<p class="none">Only the start is shown.</p>{/if}
      {:else}<p class="none">There is no preview for this kind of file.</p>{/if}
    </div>
  </div>
</dialog>

<style>
  dialog { width: min(900px, calc(100vw - 24px)); max-width: none; max-height: calc(100dvh - 32px); padding: 0; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); overflow: hidden; }
  dialog::backdrop { background: #0006; }
  .inside { display: flex; flex-direction: column; max-height: calc(100dvh - 34px); }
  header { display: flex; align-items: center; gap: 8px; padding: 10px 12px 10px 16px; border-bottom: 1px solid var(--line); } header div { flex: 1; min-width: 0; } h2 { font-size: 15px; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } p { margin: 0; }
  .view { flex: 1; min-height: 160px; overflow: auto; display: grid; background: var(--stage); }
  img, video { max-width: 100%; max-height: calc(100dvh - 110px); margin: auto; background: var(--checks); } audio { width: min(100% - 32px, 560px); margin: auto; }
  pre { margin: 0; padding: 16px; background: var(--field); white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.5 ui-monospace, monospace; } .none { padding: 24px; margin: auto; color: var(--soft); text-align: center; }
  @media (max-width: 620px) { header { flex-wrap: wrap; } header div { flex: 1 0 100%; } }
</style>
