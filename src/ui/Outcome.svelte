<script lang="ts">
  import { fileSize, formatName, savedText } from '../lib/files';
  import { isUntouched } from '../lib/doc';
  import { layout } from '../lib/layout';
  import { rateText, timeLeftText } from '../lib/video';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Bar from './Bar.svelte';
  import { editor, savesAs, type Item } from './store.svelte';

  /** What was made of a file, and the buttons to undo and save. Gone with its file, so it can't keep the result in memory. */
  let { item }: { item: Item } = $props();
  let copied = $state(false);
  /** Phones hand files to other apps. Computers mostly paste them. */
  const canShare = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [new File(['x'], 'a.png', { type: 'image/png' })] });
  /** Seconds left, once enough is done to tell. */
  let began = 0, left = $state<number | null>(null);
  $effect(() => {
    if (!item.working || !item.video) { began = 0; left = null; return; }
    const now = performance.now(), { progress } = item;
    if (!began || progress < 0.01) began = now;
    left = progress > 0.05 && now - began > 3000 ? Math.ceil(((now - began) / progress) * (1 - progress) / 1000) : null;
  });
  // The page's title says how far it is, for when another window is in front.
  $effect(() => { const busy = item.working && item.video; document.title = busy ? `${Math.round(item.progress * 100)}%, Media editor` : 'Media editor'; return () => { document.title = 'Media editor'; }; });
  const all = $derived(editor.items.length > 1 && editor.items.every((i) => i.current) ? { before: editor.items.reduce((n, i) => n + i.size, 0), after: editor.items.reduce((n, i) => n + i.current!.data.blob.size, 0) } : null);
  const waiting = $derived(editor.items.filter((i) => i.working));
  const doc = $derived(editor.live(item)), changed = $derived(!isUntouched(doc) || item.output !== null || (editor.tool === 'upscale' && editor.trying));
  const grew = $derived.by(() => { const m = item.current; return !!m && !m.data.kept && m.data.fits && !!m.output && m.data.blob.size > item.size && !item.edited && !item.video; });
  /** Why Save is off, shown when pointing at it. */
  const why = $derived(!(changed || item.fresh || editor.renames(item)) ? 'Nothing to save yet.' : '');
  const made = $derived(doc === item.doc ? item.current : null), r = $derived(made?.data), out = $derived(layout(doc, item.w, item.h).out);
  /** More pixels than the original: "545% larger" would sound like a fault. */
  const enlarged = $derived(!!r && r.width * r.height > item.w * item.h);
  const to = $derived(savesAs(item, doc));
  /** Made with other options than those on screen now. */
  const old = $derived(item.stale);
</script>

{#snippet about()}
  <input class="name" type="text" aria-label="Save as" title="The name to save it under" maxlength="180" bind:value={item.saveAs} placeholder={editor.nameFor(item, changed ? to : null, made ? { w: made.data.width, h: made.data.height } : out)}>
  {#if item.upscaling}<div class="busy soft">Upscaling… {Math.round(item.progress * 100)}%<progress value={item.progress} aria-label="Progress"></progress><button onclick={() => editor.stopUpscale(item)}>Stop</button></div>
  {:else if item.working}<div class="busy soft">Working…{#if item.video} {Math.round(item.progress * 100)}%{left === null ? '' : `, ${timeLeftText(left)}`}<progress value={item.progress} aria-label="Progress"></progress>{/if}{#if waiting.length < 2 && !(item.video && (editor.tool === 'compress' || editor.tool === 'convert'))}<button onclick={() => editor.stop(item)}>Stop</button>{/if}</div>
  {:else if made && r}
    <p class="result"><b>{fileSize(r.blob.size)}</b> {item.size && !enlarged ? `${savedText(item.size, r.blob.size)} ` : ''}
      <span class="soft">{#if item.size}{`was ${fileSize(item.size)} ${formatName[item.format]}, now `}{/if}{formatName[made.to]}, {r.width} × {r.height} px{#if r.frames}, {r.frames} frames{/if}{#if item.video}{#if r.value}, {rateText(r.value)}{/if}{:else if made.output?.smaller && made.output.mode === 'size' && !r.kept}, {['png', 'gif'].includes(made.to) ? `${r.value} colors` : `quality ${r.value}`}{/if}</span></p>
  {:else}
    <p class="result"><b>{fileSize(item.size)}</b> {'original '}<span class="soft">{formatName[item.format]}, {out.w} × {out.h} px{#if !isUntouched(doc)}, edited{/if}</span></p>
  {/if}
{/snippet}
{#snippet actions()}
  {#if canShare}<button title="Send to another app" onclick={() => editor.share()} disabled={item.working}>Share</button>
  {:else if !item.video}<button title="Copy the image, to paste into another app" onclick={async () => { copied = await editor.copy(); setTimeout(() => (copied = false), 2500); }} disabled={item.working}>{copied ? 'Copied' : 'Copy'}</button>{/if}
  {#if editor.items.length > 1}<button class="all" onclick={() => editor.saveAll()} disabled={!changed && !editor.items.some((i) => i.changed || i.fresh || editor.renames(i))}>Save all {editor.items.length} as a zip</button>{/if}
  <button class="format" aria-label="Saves as {formatName[to]}" title="What Save makes. Click to change it." onclick={() => (editor.tool = 'convert')}>{formatName[to]}<ChevronDown size={15} /></button>
  <button class="main" title={why || (/Mac|iP(hone|ad)/.test(navigator.userAgent) ? 'Save (⌘S)' : 'Save (Ctrl+S)')} onclick={() => editor.save()} disabled={!!why || item.working}>Save</button>
{/snippet}
{#snippet notes()}
  {#if item.error}<p role="alert">{item.error}</p>{/if}
  {#if old && made && !item.working}<p role="status">Options changed since this was made. Save makes it again.</p>{/if}
  {#if made && r && !item.working}
    {#if r.soundLost}<p role="alert">This browser can't read the sound, so the result is silent.</p>{/if}
    {#if r.kept && item.video}<p class="soft">Compressing would have made it larger, so the original picture was kept.</p>
    {:else if r.kept}<p class="soft">The original was already smaller, so its pixels were kept.{#if !r.clean} Any location or camera details in it are still inside.{/if}</p>{/if}
    {#if r.lowered && item.video}{#if made.output?.video.mode === 'size'}<p class="soft">The picture was made smaller to keep it clear at this file size.</p>{/if}
    {:else if r.lowered}<p class="soft">Quality was lowered to {r.value} so the file isn't larger than the original.</p>{/if}
    {#if grew}<p>This is larger than the original. {['webp', 'avif'].includes(made.to) && item.settings.smaller ? 'Try a lower quality, or keep the original.' : !item.settings.smaller ? 'For a smaller file, use Compress too.' : 'For a smaller file, try AVIF or WebP.'}</p>{/if}
    {#if !r.fits}<p role="alert">This is as small as it gets at these dimensions. {item.video ? 'Trim it or make it smaller with Resize.' : 'Allow a smaller image, or pick another format.'}</p>{/if}
  {:else if item.output && item.result && !item.working && !made}<p class="soft">Edited since it was made. Saving makes it again.</p>{/if}
  {#if waiting.length > 1}<div class="busy"><p class="soft" role="status">{waiting.length} of {editor.items.length} still being made</p><button onclick={() => editor.stop(...waiting)}>Stop all</button></div>{/if}
  {#if all}<p class="soft">All {editor.items.length} together: {fileSize(all.before)} became {fileSize(all.after)}.</p>{/if}
{/snippet}
{const said = $derived(!!item.error || (old && !!made) || waiting.length > 1 || !!all || (!item.working && (made && r ? !!r.soundLost || r.kept || r.lowered || grew || !r.fits : !!item.output && !!item.result)))}
<Bar undo={() => editor.undo()} redo={() => editor.redo()} canUndo={editor.canUndo} canRedo={editor.canRedo} {about} {actions} notes={said ? notes : undefined} />
