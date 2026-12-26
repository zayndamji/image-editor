<script lang="ts">
  import { detectFormat, fileSize, formatName, imageFromText, savedText } from '../lib/files';
  import Create from './Create.svelte';
  import { layout } from '../lib/layout';
  import CropView from './CropView.svelte';
  import Join from './Join.svelte';
  import Panel from './Panel.svelte';
  import { editor } from './store.svelte';
  import { player } from './player.svelte';
  import TimeStrip from './TimeStrip.svelte';
  import { rateText } from '../lib/video';
  import { fits, inUse, parts, resetTool, search, tools } from './tools';
  import Viewer from './Viewer.svelte';

  let query = $state(''), active = $state(0), ratio = $state<number | null>(null), over = $state(false), picker: HTMLInputElement, finder: HTMLInputElement;
  const item = $derived(editor.selected), found = $derived(search(query).filter((f) => fits(f.tool.id, item))), tool = $derived(tools.find((t) => t.id === editor.tool)!);
  const made = $derived(item?.current ?? null), r = $derived(made?.data);
  const out = $derived(item && layout(item.doc, item.w, item.h).out);
  const mac = /Mac|iP(hone|ad)/.test(navigator.userAgent);

  function pick(id: typeof editor.tool) { editor.tool = id; query = ''; }
  function drop(e: DragEvent) { e.preventDefault(); over = false; if (e.dataTransfer?.files.length) void editor.open(e.dataTransfer.files); }
  function paste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])];
    if (!files.length && !(e.target as HTMLElement).matches('textarea, input')) {
      const bytes = imageFromText(e.clipboardData?.getData('text') ?? '');
      if (bytes) files.push(new File([bytes], `pasted.${detectFormat(bytes)}`));
    }
    if (files.length) { e.preventDefault(); void editor.open(files, true); }
  }
  function keys(e: KeyboardEvent) {
    const typing = (e.target as HTMLElement).matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])');
    if (e.key === '/' && !typing) { e.preventDefault(); finder.focus(); return; }
    if (e.key === ' ' && item?.video && !typing && !(e.target as HTMLElement).matches('button, select, input, summary')) { e.preventDefault(); player.toggle(); return; }
    if (!(mac ? e.metaKey : e.ctrlKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) editor.redo(); else editor.undo(); }
    else if (key === 'y' && !typing) { e.preventDefault(); editor.redo(); }
    else if (key === 's') { e.preventDefault(); void editor.save(); }
    else if (key === 'o') { e.preventDefault(); picker.click(); }
  }
</script>

<svelte:window onkeydown={keys} onpaste={paste} ondragover={(e) => { e.preventDefault(); over = true; }}
  ondragleave={(e) => { if (!e.relatedTarget) over = false; }} ondrop={drop} />
<input bind:this={picker} type="file" accept="image/*,video/*,.mov,.mkv,.m4v,.heic,.heif,.avif,.svg,.tif,.tiff" multiple hidden
  onchange={(e) => { void editor.open([...e.currentTarget.files!]); e.currentTarget.value = ''; }}>

<main class={{ over }}>
  <nav aria-label="Tools">
    <h1>Media editor</h1>
    <input bind:this={finder} type="search" placeholder="Find a tool" aria-label="Find a tool" bind:value={query}
      onkeydown={(e) => { if (e.key === 'Enter' && found[0]) pick(found[0].tool.id); if (e.key === 'Escape') query = ''; }}>
    <div class="tools">
      {#each found as { tool: t, word }, i (t.id)}
        {#if !query && t.group !== found[i - 1]?.tool.group}<h2>{t.group}</h2>{/if}
        <button aria-current={editor.tool === t.id} onclick={() => pick(t.id)}>
          <span>{t.name}{#if word}<small>{word}</small>{/if}</span>
          {#if item && inUse(t.id, item.doc)}<small>in use</small>{/if}
        </button>
      {:else}<p class="soft">No tool matches “{query}”.</p>{/each}
    </div>
  </nav>

  <section class="work" aria-label={item?.video ? 'Video' : 'Image'}>
    {#if item}
      {#key item.id}
        {#if editor.tool === 'crop' || editor.tool === 'rotate'}<CropView {item} {ratio} />{:else}<Viewer {item} bind:active />{/if}
      {/key}
      {#if item.video}{#key item.id}<TimeStrip {item} />{/key}{/if}
    {:else}
      <div class="empty">
        <h2>Open an image or video to start</h2>
        <p>Drop files anywhere, paste one, or choose them. You can open many at once.</p>
        <p><button class="main" onclick={() => picker.click()}>Choose files</button></p>
        <p class="soft">Everything happens in this browser. Your files are never uploaded.</p>
      </div>
    {/if}
    {#if editor.left}
      <p class="message" role="alert">{tools.find((x) => x.id === editor.left!.tool)!.name} was not applied to {editor.left.item.name}.
        <span><button onclick={() => editor.applyLeft()}>Apply it</button> <button onclick={() => (editor.left = null)}>Leave it</button></span></p>
    {/if}
    {#if editor.message}<p class="message" role="alert">{editor.message} <button onclick={() => (editor.message = '')}>Close</button></p>{/if}
    {#if editor.items.length || editor.opening}
      <div class="files" aria-label="Open files">
        {#each editor.items as i (i.id)}
          <div class={['file', { selected: i === item }]} {@attach (node) => { if (i === item) node.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>
            <button class="show" aria-pressed={i === item} onclick={() => (editor.selected = i)}>
              <img src={i.thumb} alt=""><span><b>{i.name}</b>
              <small>{#if i.error}Failed{:else if i.upscaling}Upscaling… {Math.round(i.progress * 100)}%{:else if i.working}{i.video ? `Working… ${Math.round(i.progress * 100)}%` : 'Working…'}{:else if i.current}{fileSize(i.current.data.blob.size)}, {savedText(i.size, i.current.data.blob.size)}{:else}{fileSize(i.size)}{#if i.changed}, edited{/if}{/if}</small></span>
            </button>
            <button class="close" aria-label="Close {i.name}" onclick={() => editor.remove(i)}>×</button>
          </div>
        {/each}
        <button class="more" onclick={() => picker.click()}>{editor.opening ? 'Opening…' : editor.words === 'images' ? 'Add images' : 'Add files'}</button>
      </div>
    {/if}
  </section>

  <aside aria-label="Options">
    <header><h2>{tool.name}</h2>
      {#if item && inUse(editor.tool, item.doc)}<button onclick={() => { editor.discard(); editor.change(() => { item.doc = resetTool(editor.tool, item.doc); }); }}>Remove</button>{/if}
    </header>
    <div class="options">
      {#if editor.tool === 'create'}<Create />
      {:else if editor.tool === 'join' && item}<Join />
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
    </div>
    {#if item}
      <footer>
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
          <button class="main" onclick={() => editor.save()} disabled={!!editor.draft || !item.changed || item.working}>Save</button>
        </div>
        {#if editor.items.length > 1}
          <button class="all" onclick={() => editor.saveAll()} disabled={!!editor.draft || !editor.items.some((i) => i.changed)}>Save all {editor.items.length} as a zip</button>
        {/if}
        {#if editor.draft}<p class="soft">Apply or discard your changes before saving.</p>
        {:else if !item.changed}<p class="soft">Nothing to save yet.</p>{/if}
      </footer>
    {/if}
  </aside>
</main>

<style>
  main { display: grid; grid-template-columns: 212px minmax(0, 1fr) 288px; height: 100dvh; }
  main.over::after { content: 'Drop to open'; position: fixed; inset: 0; display: grid; place-items: center; font-size: 24px; background: var(--panel); opacity: 0.92; border: 3px solid var(--accent); }
  nav, aside { background: var(--panel); display: flex; flex-direction: column; min-height: 0; }
  nav { border-right: 1px solid var(--line); } aside { border-left: 1px solid var(--line); }
  h1 { font-size: 15px; margin: 14px 14px 10px; } nav input { margin: 0 14px 4px; }
  .tools { overflow: auto; padding-bottom: 12px; }
  .tools h2 { font-size: 12px; font-weight: 400; color: var(--soft); margin: 14px 14px 4px; }
  .tools button { display: flex; justify-content: space-between; align-items: baseline; width: 100%; text-align: left; border: 0; background: none; padding: 6px 14px; border-left: 3px solid transparent; }
  .tools button:hover { background: var(--hover); }
  .tools button[aria-current='true'] { border-left-color: var(--accent); background: var(--hover); font-weight: 600; }
  .tools small { color: var(--soft); font-weight: 400; } .tools span small { display: block; } .tools p { margin: 8px 14px; }
  .work { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .empty { margin: auto; padding: 24px; width: min(100%, 440px); } .empty h2 { font-size: 26px; font-weight: 600; margin: 0 0 8px; letter-spacing: -0.01em; } .empty p { margin: 0 0 16px; }
  .message { margin: 0; padding: 8px 12px; background: var(--panel); border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 12px; align-items: center; }
  .files { display: flex; overflow-x: auto; scrollbar-width: thin; background: var(--panel); border-top: 1px solid var(--line); flex: none; }
  .file { scroll-margin-right: 120px; display: flex; border-right: 1px solid var(--line); border-top: 3px solid transparent; flex: none; } .file.selected { border-top-color: var(--accent); }
  .show { display: flex; gap: 10px; align-items: center; border: 0; background: none; text-align: left; padding: 6px 4px 8px 10px; }
  .show img { width: 40px; height: 40px; object-fit: contain; background: var(--checks); } .show span { display: grid; width: 132px; }
  .show b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .show small { color: var(--soft); white-space: nowrap; }
  .close { border: 0; background: none; padding: 0 10px; color: var(--soft); font-size: 17px; } .close:hover { color: inherit; }
  .more { flex: none; position: sticky; right: 0; border-width: 0 0 0 1px; border-radius: 0; background: var(--panel); padding: 0 18px; white-space: nowrap; margin-left: -1px; }
  aside header { display: flex; justify-content: space-between; align-items: center; padding: 0 16px; min-height: 49px; border-bottom: 1px solid var(--line); } aside h2 { font-size: 15px; margin: 0; }
  .options { padding: 16px; display: grid; gap: 16px; align-content: start; overflow: auto; flex: 1; } .options p { margin: 0; }
  .apply { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; border-top: 1px solid var(--line); padding-top: 14px; } .wide { grid-column: 1 / -1; }
  footer { border-top: 1px solid var(--line); padding: 12px 16px 16px; display: grid; gap: 10px; } footer p { margin: 0; }
  .result b { font-size: 22px; font-weight: 600; margin-right: 6px; font-variant-numeric: tabular-nums; }
  .row.stop { grid-template-columns: 1fr auto; align-items: center; } progress { width: 100%; height: 6px; accent-color: var(--accent); }
  .row { display: grid; grid-template-columns: auto auto 1fr; gap: 6px; }
  @media (max-width: 800px) {
    main { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(220px, 1fr) minmax(0, 44dvh); }
    nav { border: 0; border-bottom: 1px solid var(--line); } h1, .tools h2 { display: none; } nav input { margin: 8px 12px 0; }
    .tools { display: flex; overflow-x: auto; padding: 0; scrollbar-width: none; } .tools button { flex: none; width: auto; white-space: nowrap; border: 0; border-bottom: 3px solid transparent; padding: 10px 12px; gap: 6px; } .tools button[aria-current='true'] { border-bottom-color: var(--accent); }
    aside { border: 0; border-top: 1px solid var(--line); } .show span { width: 110px; }
    aside header { min-height: 40px; } .options { padding: 12px 16px; } footer { padding: 8px 16px 12px; gap: 6px; grid-template-columns: minmax(0, 1fr); } .all { padding: 4px; } .result b { font-size: 17px; } .result br { display: none; }
  }
</style>
