<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import { fileSize, savedText } from '../lib/files';
  import Create from './Create.svelte';
  import Clips from './Clips.svelte';
  import Codes from './Codes.svelte';
  import { codes } from './codes-state.svelte';
  import CodeView from './CodeView.svelte';
  import Collage from './Collage.svelte';
  import CollageView from './CollageView.svelte';
  import CropView from './CropView.svelte';
  import Join from './Join.svelte';
  import Outcome from './Outcome.svelte';
  import Panel from './Panel.svelte';
  import RecordVideo from './RecordVideo.svelte';
  import Several from './Several.svelte';
  import Slideshow from './Slideshow.svelte';
  import Starts from './Starts.svelte';
  import Shell from './Shell.svelte';
  import { editor, type Item } from './store.svelte';
  import SvgTool from './SvgTool.svelte';
  import SvgView from './SvgView.svelte';
  import TimeStrip from './TimeStrip.svelte';
  import { inUse, parts, resetTool, tools, toolsFor, type ToolId } from './tools';
  import Viewer from './Viewer.svelte';
  import ZipTool from './ZipTool.svelte';

  /** Tools with buttons of their own, where saving the image on screen would only confuse. */
  const own: ToolId[] = ['code', 'collage', 'zip', 'pages', 'svg'];

  const photoJobs: ComponentProps<typeof Starts>['jobs'] = [{ name: 'Make photos smaller', tab: 'photo', tool: 'compress' }, { name: 'Turn HEIC into JPG', tab: 'photo', tool: 'compress' }, { name: 'Crop or resize', tab: 'photo', tool: 'crop' }, { name: 'Clear a background color', tab: 'photo', tool: 'transparency' }, { name: 'Add text or a watermark', tab: 'photo', tool: 'text' }, { name: 'Turn photos into a video', tab: 'photo', tool: 'slideshow' }];
  const videoJobs: ComponentProps<typeof Starts>['jobs'] = [{ name: 'Make a video smaller', tab: 'video', tool: 'compress' }, { name: 'Trim or cut out a part', tab: 'video', tool: 'parts' }, { name: 'Turn a video into a GIF', tab: 'video', tool: 'compress' }, { name: 'Add subtitles', tab: 'video', tool: 'subtitles' }, { name: 'Join clips', tab: 'video', tool: 'clips' }, { name: 'Take the shaking out', tab: 'video', tool: 'steady' }];
  let { choose }: { choose: () => void } = $props();
  let active = $state(0), ratio = $state<number | null>(null);
  const item = $derived(editor.selected), video = $derived(editor.kind === 'video');
  const find = (id: string) => editor.items.find((i) => i.id === id)!;
  const note = (i: Item) => (i.error ? 'Failed' : i.upscaling ? `Upscaling… ${Math.round(i.progress * 100)}%` : i.working ? (i.video ? `Working… ${Math.round(i.progress * 100)}%` : 'Working…')
    : i.current ? `${fileSize(i.current.data.blob.size)}, ${savedText(i.size, i.current.data.blob.size)}` : `${fileSize(i.size)}${i.changed ? ', edited' : ''}`);
</script>

<Shell bare={!item && !['create', 'record', 'code', 'zip'].includes(editor.tool)} label={video ? 'Video' : 'Image'} tools={toolsFor(editor.kind)} bind:tool={editor.tool} used={(id) => !!item && inUse(id, item.doc)}
  files={editor.items.map((i) => ({ id: i.id, name: i.name, note: note(i), thumb: i.thumb }))} chosen={item?.id ?? null}
  onselect={(id) => (editor.selected = find(id))} onclose={(id) => editor.remove(find(id))}
  more={video ? 'Add videos' : 'Add images'} onmore={choose} opening={editor.opening} footer={item && !own.includes(editor.tool) ? footer : undefined}>
  {#snippet work()}
    {#if editor.tool === 'code' && (codes.mode === 'make' || !item)}<CodeView />
    {:else if item && editor.tool === 'collage'}<CollageView />
    {:else if item?.format === 'svg' && editor.tool === 'svg'}{#key item.id}<SvgView {item} />{/key}
    {:else if item}
      {#key item.id}
        {#if editor.tool === 'crop' || editor.tool === 'rotate'}<CropView {item} {ratio} />{:else}<Viewer {item} bind:active />{/if}
      {/key}
      {#if item.video}{#key item.id}<TimeStrip {item} />{/key}{/if}
    {:else}
      <div class="empty">
        <h2>{video ? 'Open a video to start' : 'Open an image to start'}</h2>
        <p>Drop files anywhere, paste one, or choose them. You can open many at once.</p>
        <p><button class="main" onclick={choose}>Choose files</button>{#if video}{' '}<button onclick={() => (editor.tool = 'record')}>Record a video</button>{/if}</p>
        <p class="soft">{video ? 'MP4, MOV, WebM or MKV. Older files such as AVI, WMV, FLV, MPEG and 3GP are converted first.' : 'JPG, PNG, WebP, AVIF, GIF, HEIC, TIFF, JPEG XL, SVG, BMP or ICO.'} Everything happens in this browser. Your files are never uploaded.</p>
        <Starts jobs={video ? videoJobs : photoJobs} {choose} />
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
      {:else if editor.tool === 'code'}<Codes {item} />
      {:else if editor.tool === 'zip'}<ZipTool />
      {:else if editor.tool === 'svg' && item?.format === 'svg'}{#key item.id}<SvgTool {item} />{/key}
      {:else if editor.tool === 'svg' && item}<p>This tool is for SVG files. {item.name} is not one.</p>
      {:else if editor.tool === 'pages' && item}{#key item.id}<Several {item} />{/key}
      {:else if editor.tool === 'record'}<RecordVideo />
      {:else if editor.tool === 'slideshow' && item}<Slideshow />
      {:else if editor.tool === 'join' && item}<Join />
      {:else if editor.tool === 'collage' && item}<Collage />
      {:else if editor.tool === 'clips' && item}<Clips />
      {:else if item}
        {#key `${item.id}-${editor.tool}`}<Panel {item} bind:active bind:ratio />{/key}
        {#if parts[editor.tool]}
          <div class="apply">
            {#if editor.items.length > 1 && !['trim', 'parts', 'subtitles', 'music', 'steady'].includes(editor.tool)}
              <button class="main" onclick={() => editor.apply()} disabled={!editor.draft}>Apply</button>
              <button onclick={() => editor.apply(true)} disabled={!editor.draft}>Apply to all {editor.items.length}</button>
            {:else}<button class="main wide" onclick={() => editor.apply()} disabled={!editor.draft}>Apply</button>{/if}
            {#if editor.draft}<button class="wide" onclick={() => editor.discard()}>Discard</button>{/if}
          </div>
        {/if}
      {:else}<p class="soft">Options appear here once a file is open.</p>{/if}
  {/snippet}
</Shell>
{#snippet footer()}{#if item}{#key item.id}<Outcome {item} />{/key}{/if}{/snippet}
