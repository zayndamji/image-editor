<script lang="ts">
  import { fileSize, formatName, savedText } from '../lib/files';
  import { layout } from '../lib/layout';
  import { rateText } from '../lib/video';
  import Create from './Create.svelte';
  import Clips from './Clips.svelte';
  import CropView from './CropView.svelte';
  import Join from './Join.svelte';
  import Panel from './Panel.svelte';
  import Shell from './Shell.svelte';
  import { editor, type Item } from './store.svelte';
  import TimeStrip from './TimeStrip.svelte';
  import { inUse, parts, resetTool, tools, toolsFor } from './tools';
  import Viewer from './Viewer.svelte';

  let { choose }: { choose: () => void } = $props();
  let active = $state(0), ratio = $state<number | null>(null);
  const item = $derived(editor.selected), video = $derived(editor.kind === 'video');
  const made = $derived(item?.current ?? null), r = $derived(made?.data);
  const out = $derived(item && layout(item.doc, item.w, item.h).out);
  const find = (id: string) => editor.items.find((i) => i.id === id)!;
  const note = (i: Item) => (i.error ? 'Failed' : i.upscaling ? `Upscaling… ${Math.round(i.progress * 100)}%` : i.working ? (i.video ? `Working… ${Math.round(i.progress * 100)}%` : 'Working…')
    : i.current ? `${fileSize(i.current.data.blob.size)}, ${savedText(i.size, i.current.data.blob.size)}` : `${fileSize(i.size)}${i.changed ? ', edited' : ''}`);
</script>

<Shell label={video ? 'Video' : 'Image'} tools={toolsFor(editor.kind)} bind:tool={editor.tool} used={(id) => !!item && inUse(id, item.doc)}
  files={editor.items.map((i) => ({ id: i.id, name: i.name, note: note(i), thumb: i.thumb }))} chosen={item?.id ?? null}
  onselect={(id) => (editor.selected = find(id))} onclose={(id) => editor.remove(find(id))}
  more={video ? 'Add videos' : 'Add images'} onmore={choose} opening={editor.opening} footer={item ? footer : undefined}>
  {#snippet work()}
    {#if item}
      {#key item.id}
        {#if editor.tool === 'crop' || editor.tool === 'rotate'}<CropView {item} {ratio} />{:else}<Viewer {item} bind:active />{/if}
      {/key}
      {#if item.video}{#key item.id}<TimeStrip {item} />{/key}{/if}
    {:else}
      <div class="empty">
        <h2>{video ? 'Open a video to start' : 'Open an image to start'}</h2>
        <p>Drop files anywhere, paste one, or choose them. You can open many at once.</p>
        <p><button class="main" onclick={choose}>Choose files</button></p>
        <p class="soft">{video ? 'MP4, MOV, WebM or MKV.' : 'JPG, PNG, WebP, AVIF, GIF, HEIC, TIFF, SVG, BMP or ICO.'} Everything happens in this browser. Your files are never uploaded.</p>
      </div>
    {/if}
  {/snippet}
  {#snippet notice()}
    {#if editor.left}
      <p class="message" role="alert">{tools.find((x) => x.id === editor.left!.tool)!.name} was not applied to {editor.left.item.name}.
        <span><button onclick={() => editor.applyLeft()}>Apply it</button> <button onclick={() => (editor.left = null)}>Leave it</button></span></p>
    {/if}
  {/snippet}
  {#snippet action()}
    {#if item && inUse(editor.tool, item.doc)}<button onclick={() => { editor.discard(); editor.change(() => { item.doc = resetTool(editor.tool, item.doc); }); }}>Remove</button>{/if}
  {/snippet}
  {#snippet options()}
      {#if editor.tool === 'create'}<Create />
      {:else if editor.tool === 'join' && item}<Join />
      {:else if editor.tool === 'clips' && item}<Clips />
      {:else if item}
        {#key `${item.id}-${editor.tool}`}<Panel {item} bind:active bind:ratio />{/key}
        {#if parts[editor.tool]}
          <div class="apply">
            {#if editor.items.length > 1 && editor.tool !== 'trim'}
              <button class="main" onclick={() => editor.apply()} disabled={!editor.draft}>Apply</button>
              <button onclick={() => editor.apply(true)} disabled={!editor.draft}>Apply to all {editor.items.length}</button>
            {:else}<button class="main wide" onclick={() => editor.apply()} disabled={!editor.draft}>Apply</button>{/if}
            {#if editor.draft}<button class="wide" onclick={() => editor.discard()}>Discard</button>{/if}
          </div>
        {/if}
      {:else}<p class="soft">Options appear here once a file is open.</p>{/if}
  {/snippet}
</Shell>
{#snippet footer()}
  {#if item}
        {#if item.error}<p role="alert">{item.error}</p>
        {:else if item.upscaling}<p class="soft">Upscaling… {Math.round(item.progress * 100)}%</p>
          <div class="row stop"><progress value={item.progress} aria-label="Progress"></progress><button onclick={() => editor.stopUpscale(item)}>Stop</button></div>
        {:else if item.working && item.video}<p class="soft">Working… {Math.round(item.progress * 100)}%</p>
          <div class="row stop"><progress value={item.progress} aria-label="Progress"></progress>{#if editor.tool !== 'compress'}<button onclick={() => editor.stop(item)}>Stop</button>{/if}</div>
        {:else if item.working}<p class="soft">Working…</p>
        {:else if made && r}
          <p class="result"><b>{fileSize(r.blob.size)}</b> {`${savedText(item.size, r.blob.size)} `}<br>
            <span class="soft">{formatName[made.to]}, {r.width} × {r.height} px{#if item.video}{#if r.value}, {rateText(r.value)}{/if}{:else if made.output?.mode === 'size' && !r.kept}, {['png', 'gif'].includes(made.to) ? `${r.value} colors` : `quality ${r.value}`}{/if}</span></p>
          {#if r.soundLost}<p role="alert">This browser can't read the sound, so the result is silent.</p>{/if}
          {#if r.kept && item.video}<p class="soft">Compressing would have made it larger, so the original picture was kept.</p>
          {:else if r.kept}<p class="soft">The original was already smaller, so its pixels were kept.{#if !r.clean} Any location or camera details in it are still inside.{/if}</p>{/if}
          {#if r.lowered && item.video}{#if made.output?.video.mode === 'size'}<p class="soft">The picture was made smaller to keep it clear at this file size.</p>{/if}
          {:else if r.lowered}<p class="soft">Quality was lowered to {r.value} so the file isn't larger than the original.</p>{/if}
          {#if !r.kept && r.fits && made.output && r.blob.size > item.size && !item.edited && !item.video}
            <p>This is larger than the original. {['webp', 'avif'].includes(made.to) ? 'Try a lower quality, or keep the original.' : 'For a smaller file, try AVIF or WebP.'}</p>
          {/if}
          {#if !r.fits}<p role="alert">This is as small as it gets at these dimensions. {item.video ? 'Trim it or make it smaller with Resize.' : 'Allow a smaller image, or pick another format.'}</p>{/if}
        {:else}
          <p class="result"><b>{fileSize(item.size)}</b> {'original '}<br><span class="soft">{formatName[item.format]}, {out!.w} × {out!.h} px{#if item.edited}, edited{/if}</span></p>
          {#if item.output}<p class="soft">Edited since it was compressed. Saving compresses it again.</p>{/if}
        {/if}
        <div class="row">
          <button onclick={() => editor.undo()} disabled={!editor.canUndo}>Undo</button>
          <button onclick={() => editor.redo()} disabled={!!editor.draft || !editor.future.length}>Redo</button>
          <button class="main" onclick={() => editor.save()} disabled={!!editor.draft || !(item.changed || item.fresh) || item.working}>Save</button>
        </div>
        {#if editor.items.length > 1}
          <button class="all" onclick={() => editor.saveAll()} disabled={!!editor.draft || !editor.items.some((i) => i.changed || i.fresh)}>Save all {editor.items.length} as a zip</button>
        {/if}
        {#if editor.draft}<p class="soft">Apply or discard your changes before saving.</p>
        {:else if !item.changed && !item.fresh}<p class="soft">Nothing to save yet.</p>{/if}
  {/if}
{/snippet}
