<script lang="ts">
  import { onMount } from 'svelte';
  import { editor } from './store.svelte';

  /** `source` picks the color as it is in the original file, before any edits. `ask` starts picking at once. */
  interface Props { label: string; value: string; onchange: (color: string) => void; disabled?: boolean; source?: boolean; ask?: boolean }
  let { label, value, onchange, disabled = false, source = false, ask = false }: Props = $props();
  const id = $props.id(), mine = $derived(editor.picking?.id === id), thing = $derived(editor.kind === 'video' ? 'video' : 'image');
  function pick() { editor.picking = mine ? null : { id, source, done: (color) => onchange(color) }; }
  onMount(() => { if (ask) pick(); });
  $effect(() => () => { if (editor.picking?.id === id) editor.picking = null; });
</script>

<div class="color">
  <label for={id} id="{id}-label">{label}</label>
  <span>
    <button aria-pressed={mine} aria-describedby="{id}-label" title="Take the color from the {thing}" disabled={disabled || !editor.selected} onclick={pick}>Pick</button>
    <input {id} type="color" {value} {disabled} oninput={(e) => onchange(e.currentTarget.value)}>
  </span>
</div>
{#if mine}<p class="soft">Click the {thing} where the color is. Escape stops.</p>{/if}

<style>
  span { display: flex; gap: 6px; align-items: center; }
  button { padding: 3px 10px; }
</style>
