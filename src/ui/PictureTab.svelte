<script lang="ts">
  import { fileSize, savedText } from '../lib/files';
  import Create from './Create.svelte';
  import Clips from './Clips.svelte';
  import Codes from './Codes.svelte';
  import { codes } from './codes-state.svelte';
  import CodeView from './CodeView.svelte';
  import Collage from './Collage.svelte';
  import CollageView from './CollageView.svelte';
  import CropView from './CropView.svelte';
  import { goTo } from './go-to';
  import Join from './Join.svelte';
  import Outcome from './Outcome.svelte';
  import Panel from './Panel.svelte';
  import RecordVideo from './RecordVideo.svelte';
  import Several from './Several.svelte';
  import Slideshow from './Slideshow.svelte';
  import Start from './Start.svelte';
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

  const photoJobs = [{ name: 'Make images smaller', tool: 'compress', plan: () => editor.choose({ smaller: true }) }, { name: 'Turn HEIC into JPG', tool: 'convert', plan: () => editor.choose({ convert: true, format: 'jpeg' }) }, { name: 'Crop or resize', tool: 'crop' }, { name: 'Clear a background color', tool: 'transparency' }, { name: 'Add text or a watermark', tool: 'text' }, { name: 'Turn images into a video', tool: 'slideshow' }];
  const videoJobs = [{ name: 'Make a video smaller', tool: 'compress', plan: () => editor.choose({ smaller: true }) }, { name: 'Trim or cut out a part', tool: 'parts' }, { name: 'Turn a video into a GIF', tool: 'convert', plan: () => editor.choose({ convert: true, video: { ...editor.settings.video, format: 'gif' } }) }, { name: 'Add subtitles', tool: 'subtitles' }, { name: 'Join clips', tool: 'clips' }, { name: 'Take the shaking out', tool: 'steady' }];
  /** Why a tool has nothing to do with the file on screen, if so. */
  const off = (id: ToolId) => (!item ? '' : id === 'svg' && item.format !== 'svg' ? 'for SVG files' : id === 'pages' && !['tiff', 'heic', 'psd'].includes(item.format) ? 'for TIFF, HEIC and PSD files' : '');
  let { choose }: { choose: () => void } = $props();
  let active = $state(0), ratio = $state<number | null>(null);
  const item = $derived(editor.selected), subject = $derived(editor.subject), video = $derived(editor.kind === 'video');
  // With only the start on screen nothing else reads this, and it would hold on to the closed file.
  $effect(() => { void subject; });
  /** Whether what this tool does can also be done to the other open files. */
  const many = $derived(editor.items.length > 1 && !['trim', 'parts', 'subtitles', 'music', 'steady'].includes(editor.tool));
  /** Tools that make something without a file. */
  const alone: ToolId[] = ['create', 'record', 'code', 'zip'];
  function reset() {
    const { tool } = editor;
    if (tool !== 'upscale') return editor.edit(`reset-${tool}`, (d) => resetTool(tool, d));
    editor.discard();
    editor.change(() => { subject.doc = resetTool(tool, subject.doc); });
  }
  function close(i: Item) { if (!(i.unsaved || (editor.trying && i === item)) || confirm(`Close ${i.name} without saving?`)) editor.remove(i); }
  const find = (id: string) => editor.items.find((i) => i.id === id)!;
  const note = (i: Item) => (i.error ? 'Failed' : i.upscaling ? `Upscaling… ${Math.round(i.progress * 100)}%` : i.working ? (i.video ? `Working… ${Math.round(i.progress * 100)}%` : 'Working…')
    : i.current ? `${fileSize(i.current.data.blob.size)}${i.current.data.width * i.current.data.height > i.w * i.h ? '' : `, ${savedText(i.size, i.current.data.blob.size)}`}` : `${fileSize(i.size)}${i.edited || (i === item && editor.trying) ? ', edited' : ''}`);
</script>

<Shell waiting={item || alone.includes(editor.tool) ? undefined : video ? 'Open a video' : 'Open an image'} label={video ? 'Video' : 'Image'} tools={toolsFor(editor.kind)} bind:tool={editor.tool} used={(id) => (id === 'compress' ? !!subject.asks.smaller : id === 'convert' ? !!subject.asks.convert : inUse(id, editor.live(subject)))} {off}
  files={editor.items.map((i) => ({ id: i.id, name: i.name, note: note(i), thumb: i.thumb }))} chosen={item?.id ?? null}
  onselect={(id) => (editor.selected = find(id))} onclose={(id) => close(find(id))}
  more={video ? 'Add videos' : 'Add images'} onmore={choose} bar={item && !own.includes(editor.tool) ? bar : undefined}>
  {#snippet work()}
    {#if editor.tool === 'code' && (codes.mode === 'make' || !item)}<CodeView />
    {:else if item && editor.tool === 'collage'}<CollageView />
    {:else if item?.format === 'svg' && editor.tool === 'svg'}{#key item.id}<SvgView {item} />{/key}
    {:else if item}
      {#key item.id}
        {#if editor.tool === 'crop'}<CropView {item} {ratio} />{:else}<Viewer {item} bind:active />{/if}
      {/key}
      {#if item.video}{#key item.id}<TimeStrip {item} />{/key}{/if}
    {:else}
      <Start title={video ? 'Open a video to start' : 'Open an image to start'} lead="Drop files anywhere, paste one, or choose them. You can open many at once." {choose} jobs={video ? videoJobs : photoJobs}
        kinds={video ? 'MP4, MOV, WebM or MKV. Older files such as AVI, WMV, FLV, MPEG and 3GP are converted first.' : 'JPG, PNG, WebP, AVIF, GIF, HEIC, TIFF, JPEG XL, SVG, BMP or ICO.'}>
        <button class="main" onclick={choose}>Choose files</button>
        {#if video}<button onclick={() => goTo('video', 'record')}>Record a video</button>{/if}
      </Start>
    {/if}
  {/snippet}
  {#snippet notice()}
    {#if editor.left}
      <p class="message" role="alert">{tools.find((x) => x.id === editor.left!.tool)!.name} did not run on {editor.left.item.name}.
        <span><button onclick={() => editor.applyLeft()}>Run it</button> <button onclick={() => (editor.left = null)}>Leave it</button></span></p>
    {/if}
  {/snippet}
  {#snippet action()}
    {#if editor.tool === 'compress' && subject.asks.smaller}<button onclick={() => editor.choose({ smaller: false })}>Reset</button>
    {:else if editor.tool === 'convert' && subject.asks.convert}<button onclick={() => editor.choose({ convert: false })}>Reset</button>{/if}
    {#if inUse(editor.tool, editor.live(subject))}<button onclick={reset}>Reset</button>{/if}
  {/snippet}
  {#snippet options()}
      {#if editor.tool === 'create'}<Create />
      {:else if editor.tool === 'code'}<Codes {item} />
      {:else if editor.tool === 'zip'}<ZipTool />
      {:else if editor.tool === 'svg' && item?.format === 'svg'}{#key item.id}<SvgTool {item} />{/key}
      {:else if editor.tool === 'svg'}<p>{item ? `This tool is for SVG files. ${item.name} is not one.` : 'Open an SVG file to clean, recolor or resize it.'}</p>
      {:else if editor.tool === 'pages'}{#if item}{#key item.id}<Several {item} />{/key}{:else}<p>Open a TIFF, HEIC or Photoshop file to choose its pages, pictures or layers.</p>{/if}
      {:else if editor.tool === 'record'}<RecordVideo />
      {:else if editor.tool === 'slideshow'}<Slideshow />
      {:else if editor.tool === 'join'}<Join />
      {:else if editor.tool === 'collage'}<Collage />
      {:else if editor.tool === 'clips'}<Clips />
      {:else}
        {#key `${subject.id}-${editor.tool}`}<Panel item={subject} bind:active bind:ratio />{/key}
        {#if parts[editor.tool] && (many || editor.tool === 'upscale')}
          <div class="apply">
            {#if editor.tool === 'upscale'}<button class="main wide" onclick={() => editor.apply()} disabled={!editor.trying}>Upscale</button>{/if}
            {#if many}<button class="wide" title={editor.trying ? '' : 'Change something in this tool first.'} onclick={() => editor.apply(true)} disabled={!editor.trying}>Apply to all {editor.items.length}</button>{/if}
          </div>
        {/if}
      {/if}
  {/snippet}
</Shell>
{#snippet bar()}{#if item}{#key item.id}<Outcome {item} />{/key}{/if}{/snippet}
