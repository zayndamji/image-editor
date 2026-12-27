<script lang="ts">
  import { levels, type Level } from '../lib/pdf-state';
  import { fileSize, savedText } from '../lib/files';
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { tabs } from './tabs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  const choices = $derived(file?.choices ?? pdfs.next), numbers = $derived(choices.numbers), watermark = $derived(choices.watermark);
  let checked = $state.raw<{ state: unknown; bytes: number } | null>(null), checking = $state(false);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const waiting = $derived(!!file && !choices.hidden[pdfs.tool] && (pdfs.tool === 'numbers' ? !same(file.state.numbers, numbers) : !!watermark.text.trim() && !same(file.state.watermark, watermark)));
  function remove(part: 'numbers' | 'watermark') { choices.hidden[part] = true; file!.change({ [part]: null }); }
  const levelNames: Record<Level, string> = { light: 'Light', medium: 'Medium', strong: 'Strong' };
  async function check() {
    if (!file) return;
    checking = true;
    try { const state = file.state, bytes = (await pdfs.output(file)).length; checked = { state, bytes }; } catch (e) { tabs.message = `The size could not be worked out. ${e instanceof Error ? e.message : ''}`; }
    checking = false;
  }
</script>

<svelte:window oninput={(e) => { if ((e.target as Element).closest('#options')) choices.hidden[pdfs.tool] = false; }} />
{#if pdfs.tool === 'numbers'}
  <label class="field">Position<select bind:value={numbers.position}>
    <option value="bottom-center">Bottom middle</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option>
    <option value="top-center">Top middle</option><option value="top-left">Top left</option><option value="top-right">Top right</option></select></label>
  <label class="field">Style<select bind:value={numbers.format}><option value="n">1</option><option value="n-of">1 / 9</option><option value="page-n">Page 1</option><option value="page-n-of">Page 1 of 9</option></select></label>
  <label class="field">First number<input type="number" min="0" bind:value={numbers.start}></label>
  <div class="pair">
    <label class="field">Text size<input type="number" min="4" max="72" bind:value={numbers.size}></label>
    <label class="field">From the edge<input type="number" min="0" max="200" bind:value={numbers.margin}></label>
  </div>
  <button class="main" onclick={() => file!.change({ numbers: $state.snapshot(numbers) })} disabled={!file}>{file?.state.numbers ? 'Update page numbers' : 'Add page numbers'}</button>
  {#if file?.state.numbers}<button onclick={() => remove('numbers')}>Remove page numbers</button>{/if}
  {#if waiting}<p role="status">Shown on the page, not added yet.</p>{/if}
{:else if pdfs.tool === 'watermark'}
  <label class="field">Watermark text<input type="text" bind:value={watermark.text} placeholder="DRAFT"></label>
  <label class="field">Text size<input type="number" min="6" max="400" bind:value={watermark.size}></label>
  <label class="field">Strength: {Math.round(watermark.opacity * 100)}%<input type="range" min="0.05" max="1" step="0.05" bind:value={watermark.opacity}></label>
  <label class="field">Direction<select bind:value={() => watermark.angle, (v: number) => (watermark.angle = +v)}><option value={45}>Rising</option><option value={0}>Level</option><option value={-45}>Falling</option></select></label>
  <label class="color">Color <input type="color" bind:value={watermark.color}></label>
  <button class="main" onclick={() => file!.change({ watermark: $state.snapshot(watermark) })} disabled={!file || !watermark.text.trim()}>{file?.state.watermark ? 'Update watermark' : 'Add watermark'}</button>
  {#if file?.state.watermark}<button onclick={() => remove('watermark')}>Remove watermark</button>{/if}
  {#if file && !watermark.text.trim()}<p class="soft">Type the watermark first.</p>{/if}
  <p class="soft">Goes on every page.</p>
  {#if waiting}<p role="status">Shown on the page, not added yet.</p>{/if}
{:else}
  <fieldset>
    <legend>Make pictures inside smaller</legend>
    {#each Object.entries(levelNames) as [id, name]}
      <label class="check"><input type="radio" value={id} bind:group={choices.level}> {name}, up to {levels[id as Level].side} pixels</label>
    {/each}
  </fieldset>
  <button class="main" onclick={() => { file!.change({ compress: choices.level }); void check(); }} disabled={!file || file.state.compress === choices.level}>Compress pictures</button>
  {#if file?.state.compress}
    {#if checked?.state !== file.state}<button onclick={check} disabled={checking || !!pdfs.busy}>{checking ? 'Working out the new size…' : 'Check the new size'}</button>{/if}
    <button onclick={() => file.change({ compress: null })}>Don't compress</button>
    {#if checked?.state === file.state}<p role="status">{fileSize(checked.bytes)}, {savedText(file.size, checked.bytes).toLowerCase()}, was {fileSize(file.size)}.</p>{/if}
  {/if}
  <p class="soft">Text stays as it is, so a PDF with no pictures hardly shrinks. A picture is replaced only when the new one is smaller.</p>
{/if}

<style>
  input[type='number'], input[type='text'] { width: 100%; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; }
</style>
