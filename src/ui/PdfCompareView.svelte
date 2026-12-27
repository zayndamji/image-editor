<script lang="ts">
  import DiffView from './DiffView.svelte';
  import type { PdfComparison } from './pdf-compare.svelte';

  let { c }: { c: PdfComparison } = $props();
  let width = $state(0), height = $state(0);
  const paint = $derived.by(() => {
    const { page } = c, longest = Math.min(2400, Math.max(width, height, 300) * Math.min(2, devicePixelRatio));
    return (canvas: HTMLCanvasElement) => {
      let live = true;
      c.draw(page, longest).then(({ picture }) => {
        if (!live) return;
        canvas.width = picture.width; canvas.height = picture.height;
        canvas.getContext('2d')!.putImageData(picture, 0, 0);
      }).catch(() => {});
      return () => { live = false; canvas.width = canvas.height = 0; };
    };
  });
</script>

{#if c.how === 'words'}
  {#if c.words}<div class="words"><DiffView first={c.words[0]} second={c.words[1]} names={[c.first.name, c.second.name]} ignoreSpaces={true} same="The words are the same." /></div>
  {:else if !c.error}<p class="soft">Reading the words…</p>{/if}
{:else}
  <section aria-label="Page comparison">
    <div class="bar">
      <button onclick={() => c.step(-1)} disabled={!c.differ.some((p) => p < c.page)} aria-label="Previous difference">Previous</button>
      <span role="status">Page {c.page + 1} of {c.pages || '…'}</span>
      <button onclick={() => c.step(1)} disabled={!c.differ.some((p) => p > c.page)} aria-label="Next difference">Next</button>
    </div>
    <div class="page" bind:clientWidth={width} bind:clientHeight={height}>{#if c.ready && width}<canvas {@attach paint} aria-label="Page {c.page + 1}, with the differences marked"></canvas>{/if}</div>
  </section>
{/if}

<style>
  .words { flex: 1; min-height: 0; display: grid; }
  section { flex: 1; min-height: 0; min-width: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); }
  .bar { display: flex; justify-content: center; align-items: center; gap: 14px; padding: 6px 12px; background: var(--panel); border-bottom: 1px solid var(--line); } .bar button { padding-block: 3px; }
  .page { min-height: 0; display: grid; place-items: center; padding: 16px; } canvas { max-width: 100%; max-height: 100%; min-height: 0; object-fit: contain; }
  p { margin: auto; }
</style>
