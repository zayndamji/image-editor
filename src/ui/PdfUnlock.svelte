<script lang="ts">
  import { pdfs, type Waiting } from './pdfs.svelte';

  let { waiting }: { waiting: Waiting } = $props();
  let password = $state(''), busy = $state(false);
  async function open(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    await pdfs.unlock(waiting.id, password);
    busy = false;
  }
</script>

<div class="scroll">
<form class="empty" onsubmit={open}>
  <h2>{waiting.name} is locked</h2>
  <p>Type its password to open it. The password stays in this browser.</p>
  <label class="field">Password<input type="password" bind:value={password} autocomplete="off" {@attach (node) => node.focus()}></label>
  {#if waiting.wrong}<p role="alert">That password is not right.</p>{/if}
  <p class="start"><button class="main" disabled={busy || !password}>{busy ? 'Opening…' : 'Open'}</button> <button type="button" onclick={() => pdfs.forget(waiting.id)}>Don't open it</button></p>
</form>
</div>

<style>
  .scroll { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; }
  .start { display: flex; gap: 8px; }
  input { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; }
  .field { margin-bottom: 16px; }
  @media (max-width: 800px) { .empty { padding: 12px 16px; } .empty h2 { font-size: 18px; } }
</style>
