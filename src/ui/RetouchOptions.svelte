<script lang="ts">
  import type { Doc } from '../lib/doc';
  import type { Stroke } from '../lib/retouch';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  let { item, doc }: { item: Item; doc: Doc } = $props();
  const b = $derived(editor.brush), copies = $derived(b.kind === 'clone' || b.kind === 'heal');
  const source = $derived(editor.copying?.item === item.id ? editor.copying : null);
  const kinds: [Stroke['kind'], string, string][] = [
    ['heal', 'Heal', 'Paint over a spot. It is filled with nearby texture, matched to what is around it.'],
    ['clone', 'Clone', 'Copies one part of the image onto another.'],
    ['dodge', 'Lighten', 'Lightens where you paint (dodge). Black and white stay.'],
    ['burn', 'Darken', 'Darkens where you paint (burn). Black and white stay.'],
    ['erase', 'Erase', 'Makes what you paint clear. Save as PNG, WebP or AVIF to keep it clear.'],
  ];
  const set = (change: Partial<typeof b>) => (editor.brush = { ...editor.brush, ...change });
  $effect(() => () => { editor.choosingSource = false; });
</script>

<fieldset><legend>Brush</legend>
  {#each kinds as [kind, name]}<button aria-pressed={b.kind === kind} onclick={() => set({ kind })}>{name}</button>{/each}
</fieldset>
<p class="soft">{kinds.find((k) => k[0] === b.kind)![2]}</p>
{#if copies}
  {#if b.kind === 'clone' && !source}<p>Tap the image where to copy from.</p>
  {:else}
    <p class="row">
      <button disabled={item.blank} aria-pressed={editor.choosingSource} onclick={() => (editor.choosingSource = !editor.choosingSource)}>Choose where to copy from</button>
      {#if b.kind === 'heal' && source}<button onclick={() => (editor.copying = null)}>Choose it for me</button>{/if}
    </p>
  {/if}
{/if}
<Slider label="Brush size" normal={5} value={b.size} min={0.5} max={40} step={0.5} unit="%" onchange={(size) => set({ size })} />
<Slider label="Edge sharpness" normal={50} value={b.hard} min={0} max={100} onchange={(hard) => set({ hard })} />
<Slider label="Brush strength" normal={b.kind === 'dodge' || b.kind === 'burn' ? 30 : 100} value={b.strength[b.kind]} min={5} max={100} onchange={(v) => set({ strength: { ...b.strength, [b.kind]: v } })} />
{#if doc.retouch.length}
  <p>{doc.retouch.length} {doc.retouch.length === 1 ? 'stroke' : 'strokes'}</p>
  <button onclick={() => editor.edit('retouch-remove', (d) => ({ ...d, retouch: d.retouch.slice(0, -1) }))}>Remove the last stroke</button>
{/if}

<style>
  fieldset, .row { display: flex; flex-wrap: wrap; gap: 6px; } p { margin: 0; }
</style>
