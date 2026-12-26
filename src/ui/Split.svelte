<script lang="ts">
  import { split } from '../engine/pool';
  import { layout } from '../lib/layout';
  import Slider from './Slider.svelte';
  import type { Output } from '../lib/files';
  import { editor, outputOf, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let busy = $state(false), note = $state('');
  const n = $derived(editor.pieces.columns * editor.pieces.rows), size = $derived(layout(item.doc, item.w, item.h).out);
  async function run() {
    busy = true;
    note = '';
    try {
      const to = outputOf(item, editor.settings) as Output, still = to === 'ico' ? 'png' : to, { columns, rows } = editor.pieces;
      const files = await split(item, item.doc, still, { ...editor.settings, mode: 'quality' }, columns, rows);
      const base = item.name.replace(/\.[^.]+$/, ''), end = still === 'jpeg' ? 'jpg' : still;
      editor.saveZip(files.map((data, i) => ({ name: `${base}-row${Math.floor(i / columns) + 1}-column${(i % columns) + 1}.${end}`, data })), `${base}-pieces.zip`);
    } catch (e) { note = (e as Error).message; } finally { busy = false; }
  }
</script>

<Slider label="Columns" value={editor.pieces.columns} min={1} max={20} onchange={(columns) => (editor.pieces = { ...editor.pieces, columns })} />
<Slider label="Rows" value={editor.pieces.rows} min={1} max={20} onchange={(rows) => (editor.pieces = { ...editor.pieces, rows })} />
<p>Each piece is about {Math.round(size.w / editor.pieces.columns)} × {Math.round(size.h / editor.pieces.rows)} px.</p>
<button class="main" onclick={run} disabled={busy || n < 2}>{busy ? 'Splitting…' : `Save ${n} pieces as a zip`}</button>
<p class="soft">Pieces use the setup and shown under Compress and convert.</p>
{#if note}<p role="alert">{note}</p>{/if}
