<script lang="ts">
  import { tabs } from './tabs.svelte';
  import { zips } from './zips.svelte';
</script>

<p>See what is in a ZIP file, and open or save single files from it.</p>
<label class="file">Choose a ZIP file<input type="file" accept=".zip,.cbz,application/zip" onchange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void zips.open(file).then((note) => (tabs.message = note)); }}></label>
{#if zips.file}
  <div class="group">
    <p><b>{zips.file.name}</b><br><span class="soft">{zips.summary}</span></p>
    <button onclick={() => (zips.shown = true)}>Show its files</button>
    <button onclick={() => zips.close()}>Close the ZIP</button>
  </div>
{/if}
<p class="soft">Nothing is unpacked until you ask for a file.</p>

<style>p { margin: 0; overflow-wrap: anywhere; }</style>
