<script lang="ts">
  import { draft } from './draft.svelte';
</script>

<label class="check"><input type="checkbox" checked={draft.on} onchange={(e) => { draft.turn(e.currentTarget.checked); e.currentTarget.checked = draft.on; }}> Keep a draft on this device</label>
<p role="status">{draft.problem || (draft.on ? 'Kept: the open texts come back when you open this page again.' : 'Off. Nothing you type or open is stored.')}</p>
<p class="soft">The draft stays in this browser on this device, and anyone who uses it can read it. Closing a text removes its draft. It is not a saved file, so still save what matters.</p>
<button onclick={() => draft.turn(false)} disabled={!draft.on}>Delete the draft</button>
<p class="soft">Deleting it also turns drafts off. The open texts stay open.</p>
