<script lang="ts">
  import { renderMarkdown } from '../lib/markdown';

  let { text }: { text: string } = $props();
  let html = $state.raw('');
  // Long texts wait for a pause in typing.
  $effect(() => {
    const source = text;
    if (source.length < 50_000) { html = renderMarkdown(source); return; }
    const timer = setTimeout(() => (html = renderMarkdown(source)), 300);
    return () => clearTimeout(timer);
  });
  /** A link to a heading scrolls the preview, without changing the address of the page. */
  function follow(e: MouseEvent) {
    const link = (e.target as HTMLElement).closest('a[href^="#"]');
    if (!link) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).querySelector(`[id="${CSS.escape(link.getAttribute('href')!.slice(1))}"]`)?.scrollIntoView();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (scrolled by keyboard; links send clicks for Enter) -->
<div class="preview" role="region" aria-label="Preview" tabindex="0" onclick={follow}>
  <!-- renderMarkdown escapes every character of the text. -->
  <article>{@html html}</article>
</div>

<style>
  .preview { min-height: 0; overflow: auto; background: var(--field); padding: 20px 24px; line-height: 1.6; font-size: 15px; overflow-wrap: break-word; }
  .preview:focus-visible { outline-offset: -2px; }
  article { max-width: 44rem; margin: 0 auto; }
  article :global(:first-child) { margin-top: 0; }
  article :global(h1) { font-size: 1.7em; line-height: 1.25; } article :global(h2) { font-size: 1.35em; line-height: 1.3; } article :global(h3) { font-size: 1.1em; }
  article :global(pre) { overflow: auto; padding: 12px; background: var(--panel); border: 1px solid var(--line); }
  article :global(code) { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.92em; }
  article :global(blockquote) { margin: 1em 0; padding-left: 14px; border-left: 3px solid var(--line); color: var(--soft); }
  article :global(table) { border-collapse: collapse; display: block; overflow-x: auto; }
  article :global(th), article :global(td) { border: 1px solid var(--line); padding: 4px 10px; }
  article :global(a) { color: var(--accent); } article :global(img) { max-width: 100%; }
  article :global(li.task) { list-style: none; } article :global(li.task > input) { margin: 0 0.4em 0 -1.4em; }
  article :global(hr) { border: 0; border-top: 1px solid var(--line); }
</style>
