<script lang="ts">
  import { texts, type TextFile } from './texts.svelte';

  let { file }: { file: TextFile } = $props();
  const others = $derived(texts.items.filter((t) => t !== file));
</script>

<label class="field">Compare with
  <select value={file.against} onchange={(e) => (file.against = e.currentTarget.value)}>
    <option value="">Text pasted below</option>
    {#each others as other (other.id)}<option value={other.id}>{other.name}</option>{/each}
  </select>
</label>
{#if !others.some((o) => o.id === file.against)}
  <label class="field">Pasted text<textarea rows="8" bind:value={file.pasted} spellcheck="false"></textarea></label>
{/if}
<label class="check"><input type="checkbox" bind:checked={texts.ignoreSpaces}> Ignore differences in spacing</label>
<p class="soft">{file.pasted || file.against ? 'Shown line by line, with changed words marked.' : 'Open a second text, or paste one here, to see what differs.'}</p>
