<script lang="ts">
  import { fileSize } from '../lib/files';
  import { download, type Item } from './store.svelte';
  import { svg } from './svg.svelte';

  let { item }: { item: Item } = $props();
  const made = $derived(svg.made);
  let keep = $state(true);
  const size = $derived(svg.edits.size ?? made?.size);
  const bytes = $derived(made ? new TextEncoder().encode(made.text).length : 0);
  const round = (v: number) => Math.round(v * 100) / 100;
  function resize(side: 'w' | 'h', input: HTMLInputElement) {
    const v = input.valueAsNumber;
    if (!(v > 0 && v <= 100_000)) return void (input.value = String(round(size![side])));
    const ratio = made!.size.w / made!.size.h;
    svg.set({ size: side === 'w' ? { w: v, h: keep ? round(v / ratio) : size!.h } : { w: keep ? round(v * ratio) : size!.w, h: v } });
  }
  const recolor = (from: string, to: string) => svg.set({ colors: { ...svg.edits.colors, [from]: to } });
  function save() {
    const url = URL.createObjectURL(new Blob([made!.text], { type: 'image/svg+xml' }));
    download(url, `${item.name.replace(/\.svgz?$/i, '')}-edited.svg`);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
</script>

{#if made}
  <p class="soft">Saved as SVG, sharp at any size. The other tools work on a picture made from it, and their edits are not part of this file.</p>
  {#if made.unsafe}<p role="status">Removed {made.unsafe} {made.unsafe === 1 ? 'thing' : 'things'} that could run code or load from outside.</p>{/if}
  <div class="group">
    <div class="pair">
      <label class="field">Width<input type="number" min="1" step="any" value={round(size!.w)} onchange={(e) => resize('w', e.currentTarget)}></label>
      <label class="field">Height<input type="number" min="1" step="any" value={round(size!.h)} onchange={(e) => resize('h', e.currentTarget)}></label>
    </div>
    <label class="check"><input type="checkbox" bind:checked={keep}> Keep proportions</label>
  </div>
  <fieldset class="group"><legend>Colors</legend>
    {#each made.colors.slice(0, 40) as c (c.color)}
      <label class="color"><span>{c.color} <small class="soft">used {c.count}×</small></span><input type="color" aria-label="Change {c.color}" value={svg.edits.colors?.[c.color] ?? c.color} onchange={(e) => recolor(c.color, e.currentTarget.value)}></label>
    {:else}<p class="soft">No colors are named in this file.</p>{/each}
    {#if made.colors.length > 40}<p class="soft">Only the 40 most used of {made.colors.length} colors are shown.</p>{/if}
    {#if made.plain}<label class="color">Shapes with no color set<input type="color" value={svg.edits.fill ?? '#000000'} onchange={(e) => svg.set({ fill: e.currentTarget.value })}></label>{/if}
  </fieldset>
  <p class="soft">Cleaned: scripts, outside links, comments and editor data are left out. {fileSize(item.size)} becomes {fileSize(bytes)}.</p>
  <div class="apply">
    <button class="main" onclick={save}>Save SVG</button>
    <button onclick={() => svg.reset()} disabled={!Object.keys(svg.edits).length}>Undo changes</button>
  </div>
{:else}
  <p>{svg.note || 'Reading…'}</p>
{/if}

<style>
  p { margin: 0; }
  small { font-size: 12px; }
</style>
