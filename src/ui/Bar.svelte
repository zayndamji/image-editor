<script lang="ts">
  import type { Snippet } from 'svelte';
  import Redo from '@lucide/svelte/icons/redo-2';
  import Undo from '@lucide/svelte/icons/undo-2';

  /** The line above what is open: undo and redo, its name and size, and what can be done with the result. */
  interface Props { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean; about: Snippet; actions: Snippet; notes?: Snippet }
  let { undo, redo, canUndo, canRedo, about, actions, notes }: Props = $props();
  const mac = /Mac|iP(hone|ad)/.test(navigator.userAgent);
</script>

<div class="line">
  <button class="icon" aria-label="Undo" title="Undo ({mac ? '⌘Z' : 'Ctrl+Z'})" onclick={undo} disabled={!canUndo}><Undo size={19} /></button>
  <button class="icon" aria-label="Redo" title="Redo ({mac ? '⇧⌘Z' : 'Ctrl+Y'})" onclick={redo} disabled={!canRedo}><Redo size={19} /></button>
  <div class="about">{@render about()}</div>
  {@render actions()}
</div>
{#if notes}<div class="notes">{@render notes()}</div>{/if}
