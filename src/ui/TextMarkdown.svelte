<script lang="ts">
  import { markdownPage } from '../lib/markdown';
  import { download } from './store.svelte';
  import { texts, type TextFile } from './texts.svelte';

  let { file }: { file: TextFile } = $props();
  const views = [['both', 'Text and preview'], ['preview', 'Preview only'], ['text', 'Text only']] as const;
  function saveHtml() {
    const name = `${(file.name.trim() || 'untitled').replace(/\.(md|markdown|txt)$/i, '')}.html`;
    const url = URL.createObjectURL(new Blob([markdownPage(file.text, name)], { type: 'text/html' }));
    download(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
</script>

<div class="views" role="group" aria-label="What to show">
  {#each views as [id, name]}<button aria-pressed={texts.view === id} onclick={() => (texts.view = id)}>{name}</button>{/each}
</div>
<button onclick={saveHtml} disabled={file.blank}>Save as HTML</button>
<p class="soft">HTML in the text shows as written and never runs. Pictures on other sites are not loaded: only pictures held in the text itself are shown.</p>

<style>
  .views { display: grid; gap: 6px; }
</style>
