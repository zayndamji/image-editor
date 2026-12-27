<script lang="ts">
  import { converting } from './converting-state.svelte';
  const percent = $derived(Math.round(converting.progress * 100));
</script>

{#if converting.name}
  <section class="converting" aria-label="Converting">
    <b>Converting {converting.name}</b>
    <p>This is an older kind of file, so it is first converted to one the editor can use. Your original stays as it is.</p>
    <p class="soft" aria-hidden="true">{percent}%{converting.left ? `, ${converting.left} more waiting` : ''}</p>
    <div><progress value={converting.progress} aria-label="Converting {converting.name}"></progress><button onclick={() => converting.stop()}>Stop</button></div>
  </section>
{/if}

<style>
  .converting { position: fixed; z-index: 5; top: 56px; left: 50%; translate: -50%; width: min(420px, 100% - 24px); padding: 14px 16px; background: var(--panel); border: 1px solid var(--rule); border-radius: 8px; box-shadow: 0 8px 28px #0004; }
  b { display: block; overflow-wrap: anywhere; }
  p { margin: 6px 0; }
  p.soft { font-variant-numeric: tabular-nums; }
  div { display: flex; gap: 10px; align-items: center; }
  progress { flex: 1; min-width: 0; }
</style>
