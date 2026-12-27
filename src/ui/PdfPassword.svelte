<script lang="ts">
  import { untrack } from 'svelte';
  import type { PdfFile } from './pdfs.svelte';

  let { file }: { file: PdfFile } = $props();
  const locked = untrack(() => !!file.sources[0].password);
  let password = $state(''), again = $state('');
  /** What Save will do, in words. */
  const now = $derived(file.state.password ?? file.sources[0].password ?? '');
  function set(e: SubmitEvent) {
    e.preventDefault();
    file.change({ password });
    password = again = '';
  }
</script>

<p role="status">{file.state.password ? 'Save will lock the file with your new password.' : now ? 'The saved file keeps the password it was opened with.' : locked ? 'Save will write the file without a password.' : 'The saved file has no password.'}</p>
{#if now}<button onclick={() => file.change({ password: '' })}>Remove the password</button>{/if}
<form onsubmit={set}>
  <label class="field">New password<input type="password" bind:value={password} autocomplete="new-password"></label>
  <label class="field">The same again<input type="password" bind:value={again} autocomplete="new-password"></label>
  <button class="main" disabled={!password || password !== again}>{now ? 'Change the password' : 'Add a password'}</button>
  {#if again && password !== again}<p class="soft">The two don't match.</p>{/if}
</form>
<p class="soft">Locked with AES-256. A forgotten password cannot be recovered.</p>

<style>
  form { display: grid; gap: 12px; }
  input { width: 100%; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; }
</style>
