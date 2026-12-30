<script lang="ts">
  import { zips, type ZipFile } from './zips.svelte';

  /** Asks for the password of a locked ZIP. */
  let { zip }: { zip: ZipFile } = $props();
  let typed = $state(''), seen = $state(false), wrong = $state(false), busy = $state(false);
  async function unlock(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    wrong = !(await zips.unlock(zip, typed));
    busy = false;
  }
</script>

<form class="group first" onsubmit={unlock}>
  <p><b>This ZIP is locked.</b> You can see the names in it. Type its password to open, change or save the files.</p>
  <label class="field">Password<input type={seen ? 'text' : 'password'} autocomplete="off" bind:value={typed} oninput={() => (wrong = false)}></label>
  <label class="check"><input type="checkbox" bind:checked={seen}> Show the password</label>
  {#if wrong}<p role="alert">That password does not open it.</p>{/if}
  <button class="main" disabled={!typed || busy}>{busy ? 'Trying…' : 'Unlock'}</button>
</form>
