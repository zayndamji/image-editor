<script lang="ts">
  import type { Snippet } from 'svelte';

  /** A long list that only makes the rows in sight. Every row is `height` pixels. */
  let { count, height, row, head, width, jump }: { count: number; height: number; row: Snippet<[number]>; head?: Snippet; width?: string; jump?: { to: number } | null } = $props();
  let box = $state<HTMLDivElement>(), top = $state(0), tall = $state(600);
  const first = $derived(Math.max(0, Math.floor(top / height) - 10)), shown = $derived(Math.max(0, Math.min(count - first, Math.ceil(tall / height) + 20)));
  $effect(() => { if (jump && box) box.scrollTop = Math.max(0, jump.to * height - tall / 3); });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (so that the keyboard can scroll it) -->
<div class="scroll" role="rowgroup" tabindex="0" bind:this={box} bind:clientHeight={tall} onscroll={() => (top = box!.scrollTop)}>
  {#if head}<div class="head" style:width>{@render head()}</div>{/if}
  <div style:height="{count * height}px" style:width style:min-width="100%">
    <div style:transform="translateY({first * height}px)">
      {#each Array.from({ length: shown }, (_, i) => first + i) as i (i)}{@render row(i)}{/each}
    </div>
  </div>
</div>

<style>
  .scroll { flex: 1; min-height: 0; overflow: auto; background: var(--field); overflow-anchor: none; }
  .scroll:focus-visible { outline-offset: -2px; }
  .head { position: sticky; top: 0; z-index: 1; background: var(--panel); min-width: 100%; }
</style>
