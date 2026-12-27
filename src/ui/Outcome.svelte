<script lang="ts">
  import { fileSize, formatName, savedText } from '../lib/files';
  import { layout } from '../lib/layout';
  import { rateText, timeLeftText } from '../lib/video';
  import { editor, outputOf, type Item } from './store.svelte';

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
  const made = $derived(item.current), r = $derived(made?.data), out = $derived(layout(item.doc, item.w, item.h).out);
</script>

{#if item.error}<p role="alert">{item.error}</p>
{:else if item.upscaling}<p class="soft">Upscaling… {Math.round(item.progress * 100)}%</p>
  <div class="row stop"><progress value={item.progress} aria-label="Progress"></progress><button onclick={() => editor.stopUpscale(item)}>Stop</button></div>
{:else if item.working && item.video}<p class="soft">Working… {Math.round(item.progress * 100)}%{left === null ? '' : `, ${timeLeftText(left)}`}</p>
  <div class="row stop"><progress value={item.progress} aria-label="Progress"></progress>{#if editor.tool !== 'compress'}<button onclick={() => editor.stop(item)}>Stop</button>{/if}</div>
{:else if item.working}<div class="row stop"><p class="soft">Working…</p>{#if waiting.length < 2}<button onclick={() => editor.stop(item)}>Stop</button>{/if}</div>
{:else if made && r}
  <p class="result" role="status"><b>{fileSize(r.blob.size)}</b> {item.size ? `${savedText(item.size, r.blob.size)} ` : ''}<br>
    <span class="soft">{#if item.size}{`was ${fileSize(item.size)} ${formatName[item.format]}, now `}{/if}{formatName[made.to]}, {r.width} × {r.height} px{#if r.frames}, {r.frames} frames{/if}{#if item.video}{#if r.value}, {rateText(r.value)}{/if}{:else if made.output?.mode === 'size' && !r.kept}, {['png', 'gif'].includes(made.to) ? `${r.value} colors` : `quality ${r.value}`}{/if}</span></p>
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
  <p class="result"><b>{fileSize(item.size)}</b> {'original '}<br><span class="soft">{formatName[item.format]}, {out.w} × {out.h} px{#if item.edited}, edited{/if}</span></p>
  {#if item.output}<p class="soft">{item.result ? 'Edited since it was compressed. Saving compresses it again.' : 'Saving makes it with these edits and settings.'}</p>{/if}
{/if}
<label class="name">Save as<input type="text" maxlength="180" bind:value={item.saveAs} placeholder={editor.nameFor(item, item.changed ? made?.to ?? outputOf(item, item.output ?? { ...editor.settings, format: 'same' }) : null, made ? { w: made.data.width, h: made.data.height } : out)}></label>
<div class="row">
  <button onclick={() => editor.undo()} disabled={!editor.canUndo}>Undo</button>
  <button onclick={() => editor.redo()} disabled={!!editor.draft || !editor.future.length}>Redo</button>
  {#if canShare}<button onclick={() => editor.share()} disabled={!!editor.draft || item.working}>Share</button>
  {:else if !item.video}<button onclick={async () => { copied = await editor.copy(); setTimeout(() => (copied = false), 2500); }} disabled={!!editor.draft || item.working}>{copied ? 'Copied' : 'Copy'}</button>{/if}
  <button class="main" onclick={() => editor.save()} disabled={!!editor.draft || !(item.changed || item.fresh || editor.renames(item)) || item.working}>Save</button>
</div>
{#if waiting.length > 1}
  <div class="row stop"><p class="soft" role="status">{waiting.length} of {editor.items.length} still being made</p><button onclick={() => editor.stop(...waiting)}>Stop all</button></div>
{/if}
{#if editor.items.length > 1}
  <button class="all" onclick={() => editor.saveAll()} disabled={!!editor.draft || !editor.items.some((i) => i.changed || i.fresh || editor.renames(i))}>Save all {editor.items.length} as a zip</button>
{/if}
{#if editor.draft}<p class="soft">Apply or discard your changes before saving.</p>
{:else if !item.changed && !item.fresh && !editor.renames(item)}<p class="soft idle">Nothing to save yet.</p>{/if}
{#if all}<p class="soft">All {editor.items.length} together: {fileSize(all.before)} became {fileSize(all.after)}.</p>{/if}

<style>
  .name { display: flex; gap: 8px; align-items: center; min-width: 0; color: var(--soft); white-space: nowrap; }
  .name input { flex: 1; width: 0; min-width: 0; color: var(--text); border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 5px 10px; } .name input::placeholder { color: var(--soft); }
  /* On phones the size and the buttons share the first line, as before, and the name comes under them. */
  @media (max-width: 800px) { .name { order: 1; } .all { order: 2; } .name input { padding-block: 3px; } }
</style>
