<script lang="ts">
  import { fileSize } from '../lib/files';
  import { stepTarget } from '../lib/pdf-pages';
  import { margins, type PageSize } from '../lib/pdf-layout';
  import PdfAnnotate from './PdfAnnotate.svelte';
  import PdfExport from './PdfExport.svelte';
  import PdfForms from './PdfForms.svelte';
  import PdfGrid, { type Thumb } from './PdfGrid.svelte';
  import PdfImages from './PdfImages.svelte';
  import PdfPages from './PdfPages.svelte';
  import PdfPassword from './PdfPassword.svelte';
  import PdfRedact from './PdfRedact.svelte';
  import PdfStamps from './PdfStamps.svelte';
  import PdfText from './PdfText.svelte';
  import PdfUnlock from './PdfUnlock.svelte';
  import PdfView from './PdfView.svelte';
  import { pdfs, type PdfFile, type PdfTool } from './pdfs.svelte';
  import Shell from './Shell.svelte';
  import { tabs } from './tabs.svelte';

  let { choose }: { choose: () => void } = $props();
  const tools: { id: PdfTool; name: string; group: string; words: string[] }[] = [
    { id: 'images', name: 'Images to PDF', group: 'Make', words: ['JPG to PDF', 'PNG to PDF', 'photos to PDF', 'scan to PDF', 'A4', 'Letter'] },
    { id: 'pages', name: 'Join, split and arrange', group: 'Pages', words: ['merge PDF', 'combine PDF', 'split PDF', 'reorder pages', 'rotate PDF', 'delete pages', 'extract pages', 'thumbnails'] },
    { id: 'export', name: 'Pages to images', group: 'Pages', words: ['PDF to JPG', 'PDF to PNG', 'screenshot pages', 'convert to picture', 'resolution', 'DPI'] },
    { id: 'compress', name: 'Compress', group: 'Change', words: ['reduce file size', 'make smaller', 'optimize', 'shrink'] },
    { id: 'annotate', name: 'Text, draw and sign', group: 'Change', words: ['add text', 'annotate', 'signature', 'sign PDF', 'draw', 'stamp', 'fill and sign', 'add picture'] },
    { id: 'numbers', name: 'Page numbers', group: 'Change', words: ['number pages', 'pagination', 'footer', 'header'] },
    { id: 'watermark', name: 'Watermark', group: 'Change', words: ['stamp', 'draft', 'confidential'] },
    { id: 'hide', name: 'Redact and remove hidden data', group: 'Change', words: ['redaction', 'black out', 'censor', 'remove metadata', 'remove attachments', 'remove scripts', 'sanitize', 'privacy', 'hide text'] },
    { id: 'forms', name: 'Fill in a form', group: 'Read and fill', words: ['form', 'fields', 'fill PDF', 'checkbox', 'application'] },
    { id: 'copy', name: 'Copy text out', group: 'Read and fill', words: ['extract text', 'PDF to text', 'PDF to TXT', 'copy words'] },
    { id: 'password', name: 'Password', group: 'File', words: ['unlock PDF', 'remove password', 'protect PDF', 'encrypt', 'lock'] },
  ];
  const file = $derived(pdfs.chosen);
  /** Tools that work on all the pages at once show them all. The others show one, large. */
  const grid = $derived(pdfs.tool === 'pages' || pdfs.tool === 'export' || pdfs.tool === 'compress' || pdfs.tool === 'password');
  const thumbs = $derived<Thumb[]>((file?.state.pages ?? []).map((page, i) => {
    const source = file!.sources[page.src], info = source.reader.pages[page.index];
    return {
      id: page.id, key: `${page.id}/${page.turn}`, label: `Page ${i + 1}`,
      draw: (canvas, width, height) => {
        const [x0, y0, x1, y1] = info.box, side = (info.rotate + page.turn) % 180 === 0;
        const scale = Math.min(width / (side ? x1 - x0 : y1 - y0), height / (side ? y1 - y0 : x1 - x0)) * Math.min(2, devicePixelRatio);
        return source.reader.draw(page.index, canvas, scale, page.turn);
      },
    };
  }));
  function close(f: PdfFile) { if (!(f.saved === null || (f.changed && f.canUndo)) || confirm(`Close ${f.name} without saving?`)) pdfs.remove(f); }
  async function make() {
    try { await pdfs.makeFromImages(); } catch (e) { tabs.message = `The PDF could not be made. ${e instanceof Error ? e.message : ''}`; }
  }
  async function addImages(input: HTMLInputElement) {
    const files = [...input.files ?? []];
    input.value = '';
    tabs.message = await pdfs.addImages(files);
  }
</script>

<Shell label="PDF" {tools} bind:tool={pdfs.tool} files={pdfs.items.map((i) => ({ id: i.id, name: i.name, note: `${fileSize(i.size)}, ${i.state.pages.length} ${i.state.pages.length === 1 ? 'page' : 'pages'}` }))} chosen={file?.id ?? null}
  onselect={(id) => (pdfs.chosen = pdfs.items.find((i) => i.id === id)!)} onclose={(id) => close(pdfs.items.find((i) => i.id === id)!)} more="Add files" onmore={choose} opening={0} footer={file && !pdfs.locked.length ? footer : undefined}>
  {#snippet work()}
    {#if pdfs.locked.length}
      {#key pdfs.locked[0].id}<PdfUnlock waiting={pdfs.locked[0]} />{/key}
    {:else if pdfs.tool === 'images' && pdfs.images.length}
      <PdfImages />
    {:else if file && !grid && pdfs.tool !== 'images'}
      {#key file.id}<PdfView {file} />{/key}
    {:else if file && pdfs.tool !== 'images'}
      {#key file.id}<PdfGrid items={thumbs} selected={file.selected} onselect={(ids) => file.select(ids)} onmove={(ids, to) => file.move(ids, to)} onstep={(ids, step) => file.move(ids, stepTarget(file.state.pages, ids, step))} onturn={(ids) => file.turn(90, ids)} ondelete={(ids) => file.drop(ids)} onopen={(at) => { file.page = at; pdfs.tool = 'annotate'; }} />{/key}
    {:else}
      <div class="empty">
        {#if pdfs.tool === 'images'}
          <h2>Make a PDF from pictures</h2>
          <p>Drop pictures anywhere, or choose them. Each becomes a page, and you can reorder them first.</p>
          <p>{@render picker('Choose pictures', 'main')}</p>
        {:else}
          <h2>Open a PDF</h2>
          <p>Drop files anywhere, or choose them.</p>
          <p class="start"><button class="main" onclick={choose}>Choose files</button> <button onclick={() => (pdfs.tool = 'images')}>Make one from pictures</button></p>
        {/if}
        <p class="soft">Everything happens in this browser. Your files are never uploaded.</p>
      </div>
    {/if}
  {/snippet}
  {#snippet options()}
    {#if pdfs.locked.length}<p class="soft">Open the locked file first.</p>
    {:else if pdfs.tool === 'images'}
      <label class="field">Page size<select bind:value={() => pdfs.imagePage.size, (size: PageSize) => (pdfs.imagePage.size = size)}>
        <option value="a4">A4</option><option value="letter">Letter</option><option value="image">Same as each picture</option></select></label>
      <label class="field">Margins<select bind:value={() => pdfs.imagePage.margin, (margin: number) => (pdfs.imagePage.margin = margin)}>
        {#each Object.entries(margins) as [name, points]}<option value={points}>{name}</option>{/each}</select></label>
      {@render picker('Add pictures')}
      <button class="main" onclick={make} disabled={!pdfs.images.length || !!pdfs.busy}>{pdfs.busy || 'Make PDF'}</button>
      <p class="soft">{pdfs.images.length ? `${pdfs.images.length} ${pdfs.images.length === 1 ? 'page' : 'pages'}. Drag a picture or use its arrows to reorder.` : 'JPG pictures go in without being encoded again.'}</p>
    {:else if !file}<p class="soft">Options appear here once a PDF is open.</p>
    {:else if pdfs.tool === 'export'}
      <PdfExport {file} />
    {:else if pdfs.tool === 'hide'}
      <PdfRedact {file} />
    {:else if pdfs.tool === 'password'}
      {#key file.id}<PdfPassword {file} />{/key}
    {:else if pdfs.tool === 'forms'}
      {#key file.id}<PdfForms {file} />{/key}
    {:else if pdfs.tool === 'copy'}
      {#key file.id}<PdfText {file} />{/key}
    {:else if pdfs.tool === 'annotate'}
      <PdfAnnotate {file} />
    {:else if pdfs.tool !== 'pages'}
      {#key `${file.id} ${pdfs.tool}`}<PdfStamps {file} />{/key}
    {:else}
      {#key file.id}<PdfPages {file} />{/key}
    {/if}
  {/snippet}
</Shell>

{#snippet picker(text: string, kind = '')}
  <label class={['file', kind]}>{text}<input type="file" accept="image/*,.heic,.heif,.avif,.tif,.tiff" multiple onchange={(e) => addImages(e.currentTarget)}></label>
{/snippet}
{#snippet footer()}
  {#if file}
    <p class="result"><b>{fileSize(file.size)}</b> {file.changed ? 'not saved ' : ''}<br><span class="soft">{file.name}</span></p>
    <div class="row">
      <button onclick={() => file.undo()} disabled={!file.canUndo}>Undo</button>
      <button onclick={() => file.redo()} disabled={!file.canRedo}>Redo</button>
      <button class="main" onclick={() => pdfs.save()} disabled={!!pdfs.busy}>{pdfs.busy || 'Save'}</button>
    </div>
  {/if}
{/snippet}

<style>
  .start { display: flex; gap: 8px; flex-wrap: wrap; }
  .file.main { display: inline-block; background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600; }
</style>
