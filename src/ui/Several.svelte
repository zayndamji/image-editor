<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { openSeveral } from '../engine/several';
  import { uniqueNames } from '../lib/files';
  import { saveName } from '../lib/zip';
  import { download, editor, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const format = $derived(item.format === 'tiff' || item.format === 'heic' || item.format === 'psd' ? item.format : null);
  let file = $state.raw<Awaited<ReturnType<typeof openSeveral>> | null>(null);
  let chosen = $state.raw<number[]>([]), busy = $state(''), note = $state(''), gone = false;
  const thumbs: (ImageBitmap | null)[] = $state.raw([]);
  let drawn = $state(0);
  onDestroy(() => { gone = true; file?.close(); });

  async function read() {
    if (!format) return;
    try {
      const { openSeveral } = await import('../engine/several');
      const made = await openSeveral(format, item.original);
      if (gone) return made.close();
      file = made;
      // Small pictures one by one, as they are made. Very long files show only the first ones.
      for (let i = 0; i < Math.min(60, made.parts.length) && !gone; i++) {
        try { thumbs[i] = await made.thumb(i, 96); } catch { thumbs[i] = null; }
        drawn++;
      }
    } catch (e) { if (!gone) note = (e as Error).message; }
  }
  void read();

  const stem = $derived(item.name.replace(/\.[^.]*$/, ''));
  const nameOf = (i: number) => saveName(`${stem}-${format === 'psd' ? `${i + 1}-${file!.parts[i].name.replace(/[/\\]/g, '-')}` : `${format === 'tiff' ? 'page' : 'image'}-${i + 1}`}.png`);
  async function run(what: string, job: () => Promise<void>) {
    busy = what;
    note = '';
    try { await job(); } catch (e) { note = (e as Error).message; }
    busy = '';
  }
  const save = (i: number) => run(`save-${i}`, async () => {
    const url = URL.createObjectURL(await file!.png(i));
    download(url, nameOf(i));
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  const made = async (list: number[]) => {
    const files: File[] = [];
    for (const i of list) files.push(new File([await file!.png(i)], nameOf(i)));
    return files;
  };
  const openChosen = () => run('open', async () => {
    const opened = await editor.open(await made(chosen), true);
    for (const o of opened) o.fresh = true;
    if (opened.length) editor.tool = 'compress';
  });
  const zipChosen = () => run('zip', async () => {
    const files = await made(chosen), names = uniqueNames(files.map((f) => f.name));
    editor.saveZip(await Promise.all(files.map(async (f, i) => ({ name: names[i], data: new Uint8Array(await f.arrayBuffer()) }))), `${stem}.zip`);
  });
  const show = (i: number) => (canvas: HTMLCanvasElement) => {
    void drawn;
    const bitmap = thumbs[i];
    if (!bitmap) return;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  };
  const word = $derived(format === 'psd' ? 'layers' : format === 'tiff' ? 'pages' : 'images');
</script>

{#if !format}
  <p>This file holds one image.</p>
  <p class="soft">Open a TIFF with several pages, a HEIC burst or a PSD with layers to choose among them here.</p>
{:else if !file}
  <p role="status">{note || 'Reading the file…'}</p>
{:else}
  <p>{file.parts.length} {file.parts.length === 1 ? word.slice(0, -1) : word}{format === 'psd' ? '. The image on screen is all of them together.' : ''}</p>
  {#if format === 'psd'}<p class="soft">A layer is saved as it is stored, at its own size, without its blend mode, opacity or mask.</p>{/if}
  {#if file.parts.length > 1}
    <label class="check"><input type="checkbox" checked={chosen.length === file.parts.length} onchange={(e) => (chosen = e.currentTarget.checked ? file!.parts.map((_, i) => i) : [])}> Choose all</label>
  {/if}
  <ul>
    {#each file.parts as p, i}
      <li>
        <label><input type="checkbox" checked={chosen.includes(i)} onchange={(e) => (chosen = e.currentTarget.checked ? [...chosen, i].sort((a, b) => a - b) : chosen.filter((c) => c !== i))}>
          <canvas width="1" height="1" {@attach show(i)}></canvas>
          <span>{p.name}<small>{p.w} × {p.h} px{p.hidden ? ', hidden' : ''}</small></span></label>
        <button onclick={() => save(i)} disabled={!!busy} aria-label="Save {p.name} as PNG" title="Save as PNG">{busy === `save-${i}` ? '…' : 'PNG'}</button>
      </li>
    {/each}
  </ul>
  {#if note}<p role="alert">{note}</p>{/if}
  <div class="apply">
    <button class="main wide" onclick={openChosen} disabled={!!busy || !chosen.length}>{busy === 'open' ? 'Opening…' : `Open chosen as images${chosen.length ? ` (${chosen.length})` : ''}`}</button>
    <button class="wide" onclick={zipChosen} disabled={!!busy || !chosen.length}>{busy === 'zip' ? 'Making…' : 'Save chosen as a zip'}</button>
  </div>
{/if}

<style>
  p { margin: 0; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--rule); padding: 6px 0; }
  li label { display: flex; align-items: center; gap: 8px; min-width: 0; }
  canvas { width: 40px; height: 40px; object-fit: contain; background: var(--checks); flex: none; }
  span { min-width: 0; overflow-wrap: anywhere; } small { display: block; color: var(--soft); }
</style>
