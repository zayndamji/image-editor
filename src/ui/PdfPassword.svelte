<script lang="ts">
  import { pdfs, type PdfFile } from './pdfs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  const choices = $derived(file?.choices ?? pdfs.next);
  const locked = $derived(!!file?.sources[0].password);
  /** What Save will do, in words. */
  const now = $derived(file?.state.password ?? file?.sources[0].password ?? '');
  function set(e: SubmitEvent) {
    e.preventDefault();
    if (!file) return;
    file.change({ password: choices.password });
    choices.password = choices.again = '';
  }
</script>

{#if file}<p role="status">{file.state.password ? 'Save will lock the file with your new password.' : now ? 'The saved file keeps the password it was opened with.' : locked ? 'Save will write the file without a password.' : 'The saved file has no password.'}</p>{/if}
{#if now}<button onclick={() => file!.change({ password: '' })}>Remove the password</button>{/if}
<form onsubmit={set}>
  <label class="field">New password<input type="password" bind:value={choices.password} autocomplete="new-password"></label>
  <label class="field">The same again<input type="password" bind:value={choices.again} autocomplete="new-password"></label>
  <button class="main" disabled={!file || !choices.password || choices.password !== choices.again}>{now ? 'Change the password' : 'Add a password'}</button>
  {#if choices.again && choices.password !== choices.again}<p class="soft">The two don't match.</p>{/if}
</form>
<p class="soft">Locked with AES-256. A forgotten password cannot be recovered.</p>

<style>
  form { display: grid; gap: 12px; }
  input { width: 100%; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; }
</style>
