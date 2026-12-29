<script lang="ts">
  import { sameAsked } from '../lib/doc';
  import { formatName } from '../lib/files';
  import { editor, outputOf, type Item } from './store.svelte';

  /** Under Compress and Convert: sees the result before saving, and does the same to all open files. */
  let { item, tool }: { item: Item; tool: 'compress' | 'convert' } = $props();
  const on = $derived(tool === 'compress' ? !!item.asks.smaller : !!item.asks.convert), to = $derived(formatName[outputOf(item, item.asks)]);
  const done = $derived(!!item.output && !!item.current && sameAsked(item.output, item.settings, !!item.video));
</script>

{#if on}
  <div class="apply">
    {#if item.working && item.video}<button class="wide" onclick={() => editor.stop(item)}>Stop</button>
    {:else if done}<p class="soft wide" role="status">{tool === 'compress' ? 'Compressed' : 'Converted'}. Save keeps this file.</p>
    {:else}<button class="wide" onclick={() => editor.make()} disabled={item.working || item.blank}>{item.working ? 'Working…' : 'See the result'}</button>{/if}
    {#if editor.items.length > 1 && !(item.working && item.video)}<button class="wide" onclick={() => editor.makeAll(tool)}>{tool === 'compress' ? 'Compress' : 'Convert'} all {editor.items.length}{tool === 'convert' ? ` to ${to}` : ''}</button>{/if}
  </div>
{/if}
