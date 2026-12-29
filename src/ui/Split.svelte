<script lang="ts">
  import { resolve } from '../lib/asked';
  import { split } from '../engine/pool';
  import { edges, type Pieces } from '../lib/cuts';
  import { layout } from '../lib/layout';
  import Slider from './Slider.svelte';
  import type { Output } from '../lib/files';
  import { editor, outputOf, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let busy = $state(false), note = $state('');
  const pieces = $derived(editor.pieces), size = $derived(layout(item.doc, item.w, item.h).out);
  const at = $derived(edges(pieces, size.w, size.h)), columns = $derived(at.x.length - 1), n = $derived(columns * (at.y.length - 1));
  const set = (change: Partial<Pieces>) => (editor.pieces = { ...editor.pieces, ...change });
  const pixels = (key: 'width' | 'height', e: Event & { currentTarget: HTMLInputElement }) => {
    const v = Math.round(e.currentTarget.valueAsNumber);
    if (v >= 1) set({ [key]: v });
    e.currentTarget.value = String(editor.pieces[key]);
  };
  async function run() {
    busy = true;
    note = '';
    try {
      const to = outputOf(item, item.asks) as Output, still = to === 'ico' ? 'png' : to, across = columns;
      const files = await split(item, item.doc, still, { ...resolve(item.asks, item, item.doc), mode: 'quality' }, editor.pieces);
      const base = item.name.replace(/\.[^.]+$/, ''), end = still === 'jpeg' ? 'jpg' : still;
      editor.saveZip(files.map((data, i) => ({ name: `${base}-row${Math.floor(i / across) + 1}-column${(i % across) + 1}.${end}`, data })), `${base}-pieces.zip`);
    } catch (e) { note = (e as Error).message; } finally { busy = false; }
  }
</script>

<label class="field">Cut into
  <select value={pieces.by} onchange={(e) => set({ by: e.currentTarget.value as Pieces['by'] })}><option value="grid">Columns and rows</option><option value="size">Pieces of a size</option><option value="cuts">Cuts where I say</option></select>
</label>
{#if pieces.by === 'grid'}
  <Slider label="Columns" normal={3} value={pieces.columns} min={1} max={20} onchange={(columns) => set({ columns })} />
  <Slider label="Rows" normal={3} value={pieces.rows} min={1} max={20} onchange={(rows) => set({ rows })} />
  {#if !item.blank}<p>Each piece is about {Math.round(size.w / pieces.columns)} × {Math.round(size.h / pieces.rows)} px.</p>{/if}
{:else if pieces.by === 'size'}
  <div class="pair">
    <label class="field">Piece width<input type="number" min="1" value={pieces.width} onchange={(e) => pixels('width', e)}></label>
    <label class="field">Piece height<input type="number" min="1" value={pieces.height} onchange={(e) => pixels('height', e)}></label>
  </div>
  {#if !item.blank}<p>{columns} across and {at.y.length - 1} down. The last pieces can be smaller.</p>{/if}
{:else}
  <label class="field">Cut at, from the left<input type="text" inputmode="numeric" placeholder="400, 800" value={pieces.across} oninput={(e) => set({ across: e.currentTarget.value })}></label>
  <label class="field">Cut at, from the top<input type="text" inputmode="numeric" placeholder="300" value={pieces.down} oninput={(e) => set({ down: e.currentTarget.value })}></label>
  <p class="soft">Numbers in pixels, with spaces or commas between them.{item.blank ? '' : ` The image is ${size.w} × ${size.h} px.`}</p>
{/if}
<button class="main" onclick={run} disabled={busy || n < 2 || item.blank}>{busy ? 'Splitting…' : item.blank ? 'Save pieces as a zip' : `Save ${n} pieces as a zip`}</button>
<p class="soft">Pieces use the format and quality chosen under Convert and Compress.</p>
{#if note}<p role="alert">{note}</p>{/if}

<style>p { margin: 0; } input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; }</style>
