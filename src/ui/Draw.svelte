<script lang="ts">
  import type { Mark } from '../lib/doc';
  import ColorField from './ColorField.svelte';
  import Slider from './Slider.svelte';
  import TimeSpan from './TimeSpan.svelte';
  import { editor, type Item } from './store.svelte';

  let { item, active = $bindable() }: { item: Item; active: number } = $props();
  const kinds: [typeof editor.drawing, string][] = [['select', 'Select'], ['pen', 'Pen'], ['highlighter', 'Highlighter'], ['arrow', 'Arrow'], ['line', 'Line'], ['box', 'Box'], ['oval', 'Oval'], ['step', 'Numbered step']];
  const marks = $derived(editor.view(item).marks), mode = $derived(editor.drawing);
  const chosen = $derived(mode === 'select' ? marks.find((m) => m.id === active) : undefined);
  /** What the options below are about: the selected mark, or the next one drawn. */
  const look = $derived(mode === 'select' ? chosen : { kind: mode, ...editor.ink(mode) });
  function set(change: Partial<Pick<Mark, 'color' | 'size' | 'fill' | 'from' | 'to'>>) {
    if (mode !== 'select') return editor.setInk(mode, change);
    const id = active;
    editor.edit(`mark-${id}-${Object.keys(change)}`, (d) => ({ ...d, marks: d.marks.map((m) => (m.id === id ? { ...m, ...change } : m)) }));
  }
</script>

<fieldset><legend>Draw with</legend>
  {#each kinds as [id, name]}<button aria-pressed={mode === id} onclick={() => (editor.drawing = id)}>{name}</button>{/each}
</fieldset>
{#if look}
  <ColorField label="Color" value={look.color} onchange={(color) => set({ color })} />
  {#if !((look.kind === 'box' || look.kind === 'oval') && look.fill)}<Slider label="Thickness" normal={mode === 'highlighter' || look.kind === 'highlighter' ? 5 : 1} value={look.size} min={0.1} max={15} step={0.1} unit="%" onchange={(size) => set({ size })} />{/if}
  {#if look.kind === 'box' || look.kind === 'oval'}<label class="check"><input type="checkbox" checked={look.fill} onchange={(e) => set({ fill: e.currentTarget.checked })}> Fill it in</label>{/if}
{/if}
{#if mode !== 'select'}<p class="soft">{mode === 'step' ? 'Click' : 'Drag on'} the {item.video ? 'video' : 'image'}{mode === 'step' ? ' to place the next number.' : ' to draw.'} {marks.length ? 'Use Select to move or change what you drew.' : ''}</p>
{:else if chosen}
  {#if item.video}<TimeSpan {item} value={chosen} name="This drawing" onchange={set} />{/if}
  <button onclick={() => editor.removeMark(chosen.id)}>Remove it</button>
  <p class="soft">Drag it to move it{chosen.kind === 'pen' || chosen.kind === 'highlighter' || chosen.kind === 'step' ? '' : ', or drag its ends to change its shape'}. Delete removes it.</p>
{:else}<p class="soft">{marks.length ? 'Click something you drew.' : 'Nothing is drawn yet.'}</p>{/if}

<style>
  fieldset { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } legend { grid-column: 1 / -1; } fieldset button { padding-inline: 4px; }
  p { margin: 0; }
</style>
