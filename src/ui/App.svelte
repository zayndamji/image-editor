<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { releaseEffects } from '../engine/effects-gl';
  import { releasePreview } from '../engine/pool';
  import { detectFormat, fileSize, imageFromText } from '../lib/files';
  import AudioTab from './AudioTab.svelte';
  import { draft } from './draft.svelte';
  import { goTo as go } from './go-to';
  import { openFiles } from './open';
  import { pdfs } from './pdfs.svelte';
  import PdfTab from './PdfTab.svelte';
  import PictureTab from './PictureTab.svelte';
  import { arrive, glide } from './motion';
  import { player } from './player.svelte';
  import Settings from './Settings.svelte';
  import CommandBar from './CommandBar.svelte';
  import Converting from './Converting.svelte';
  import { converting } from './converting-state.svelte';
  import { screenRecorder } from './screen-recorder.svelte';
  import { recorder } from './recorder.svelte';
  import { soundPlayer, sounds } from './sounds.svelte';
  import { editor } from './store.svelte';
  import { tabNames, tabs, type Tab } from './tabs.svelte';
  import TextTab from './TextTab.svelte';
  import { texts } from './texts.svelte';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { tabIcons } from './icons';
  import { droppedFiles } from './dropped';
  import ZipTab from './ZipTab.svelte';
  import { zips } from './zips.svelte';

  let over = $state(false), picker: HTMLInputElement;
  const mac = /Mac|iP(hone|ad)/.test(navigator.userAgent), names = Object.keys(tabNames) as Tab[];
  const now = $derived(tabs.now === 'audio' ? sounds : tabs.now === 'text' ? texts : tabs.now === 'pdf' ? pdfs : tabs.now === 'zip' ? zips : editor);
  const count = (tab: Tab) => (tab === 'audio' ? sounds.items.length : tab === 'text' ? texts.items.length : tab === 'pdf' ? pdfs.items.length : tab === 'zip' ? zips.items.length : editor.count(tab));
  const accept: Record<Tab, string> = {
    photo: 'image/*,.heic,.heif,.avif,.jxl,.svg,.tif,.tiff,.cr2,.cr3,.nef,.arw,.dng,.psd', video: 'video/*,.mov,.mkv,.m4v,.avi,.wmv,.asf,.flv,.mpg,.mpeg,.vob,.ts,.m2ts,.mts,.3gp,.3g2,.divx',
    audio: 'audio/*,.mp3,.m4a,.aac,.ogg,.opus,.flac,.wav,.wma',
    text: 'text/*,.txt,.md,.csv,.json,.srt,.vtt,.log,.xml,.yml,.yaml,.ini',
    pdf: 'application/pdf,.pdf,image/*,.heic,.heif,.avif,.jxl,.tif,.tiff',
    zip: '',
  };
  const choose = () => picker.click(), mark = glide('[aria-selected=true]');
  let main = $state<HTMLElement>(), shown = tabs.now;
  $effect(() => { if (tabs.now !== shown) { shown = tabs.now; arrive(main, 0, 0); } });
  /** Room for the kinds of file in a column at the side. Otherwise they are a strip on top, which scrolls. */
  const wide = new MediaQuery('min-width: 1100px');
  draft.start();

  function tabKeys(e: KeyboardEvent) {
    const at = names.indexOf(tabs.now), next = ({ ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1 + names.length, ArrowUp: at - 1 + names.length, Home: 0, End: names.length - 1 } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault();
    go(names[next % names.length]);
    document.getElementById(`tab-${tabs.now}`)!.focus();
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    over = false;
    const files = [...e.dataTransfer?.files ?? []];
    if (tabs.now === 'zip' && e.dataTransfer && [...e.dataTransfer.items].some((i) => i.webkitGetAsEntry?.()?.isDirectory)) return void droppedFiles(e.dataTransfer).then((list) => zips.add(list), () => (tabs.message = 'That folder could not be read.'));
    if (files.length === 1 && files[0].type.startsWith('image/') && editor.dropped) editor.dropped(files[0]);
    else if (files.length) void openFiles(files);
  }
  /** Said by screen readers. The region is always there, since one that appears with its words in it is often missed. */
  const said = $derived.by(() => {
    const i = tabs.now === 'photo' || tabs.now === 'video' ? editor.selected : tabs.now === 'audio' ? sounds.chosen : null, made = i?.working ? null : i?.current;
    return tabs.opening ? 'Opening' : i?.working ? 'Working' : made ? `Done, ${fileSize('data' in made ? made.data.blob.size : made.blob.size)}` : '';
  });
  function paste(e: ClipboardEvent) {
    if (tabs.now === 'audio' && sounds.pastes(e.clipboardData)) return; // the Audio tab takes it
    const files = [...(e.clipboardData?.files ?? [])];
    if (!files.length && !(e.target as HTMLElement).matches('textarea, input')) {
      const bytes = imageFromText(e.clipboardData?.getData('text') ?? '');
      if (bytes) files.push(new File([bytes], `pasted.${detectFormat(bytes)}`));
    }
    if (files.length) { e.preventDefault(); void openFiles(files, true); }
  }
  function keys(e: KeyboardEvent) {
    const target = e.target as HTMLElement, typing = target.matches('textarea:not(.page), input:not([type=range]):not([type=checkbox]):not([type=radio])');
    if (e.key === ' ' && !target.matches('textarea, button, select, input, summary')) {
      if (tabs.now === 'video' && editor.selected) { e.preventDefault(); player.toggle(); }
      if (tabs.now === 'audio' && sounds.chosen) { e.preventDefault(); soundPlayer.toggle(sounds.chosen); }
      return;
    }
    if (e.key === '/' && !typing && !target.matches('textarea') && !document.querySelector('dialog[open]')) { e.preventDefault(); tabs.commands = true; return; }
    if (e.key === '?' && !typing && !target.matches('textarea')) { e.preventDefault(); tabs.panel = 'keys'; return; }
    if (!(mac ? e.metaKey : e.ctrlKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) tabs.commands = true; }
    else if (key === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) now.redo(); else now.undo(); }
    else if (key === 'y' && !typing) { e.preventDefault(); now.redo(); }
    else if (key === 's') { e.preventDefault(); void now.save(); }
    else if (key === 'c' && !typing && !target.matches('textarea') && tabs.now === 'photo' && editor.selected && !String(getSelection())) { e.preventDefault(); void editor.copy(); }
    else if (key === 'o') { e.preventDefault(); choose(); }
  }
  /** Work that is in no file yet would be gone, so ask before the page closes. Only texts can be held by a draft. */
  function leaving(e: BeforeUnloadEvent) {
    const kept = draft.flush();
    if ((!kept && texts.items.some((t) => t.changed)) || pdfs.changed || zips.items.some((z) => z.changed && z.items.length > 0) || editor.unsaved || sounds.items.some((s) => s.unsaved)) e.preventDefault();
  }
  // What is on screen takes the most memory, so it goes when its tab does.
  $effect(() => { if (tabs.now !== 'photo' || !editor.count('photo')) releasePreview(); });
  $effect(() => { if (tabs.now !== 'video' || !editor.count('video')) releaseEffects(); });
  /** Browsers can keep a whole page for the Back button. Nothing opened here should stay that long. */
  function left(e: PageTransitionEvent) {
    screenRecorder.cancel();
    recorder.cancel();
    if (!e.persisted) return void draft.flush();
    draft.pause();
    converting.stopAll();
    editor.closeAll();
    for (const s of [...sounds.items]) sounds.remove(s);
    sounds.long = [];
    for (const t of [...texts.items]) texts.remove(t);
    pdfs.closeAll();
    zips.closeAll();
  }
</script>

<svelte:window onpagehide={left} onpageshow={(e) => { if (e.persisted) draft.resume(); }} onkeydown={keys} onpaste={paste} onbeforeunload={leaving} ondragover={(e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); over = true; }}
  ondragleave={(e) => { if (!e.relatedTarget) over = false; }} ondrop={drop} />
<input bind:this={picker} type="file" accept={accept[tabs.now] && `${accept[tabs.now]},.zip`} multiple hidden
  onchange={(e) => { void openFiles([...e.currentTarget.files!]); e.currentTarget.value = ''; }}>

<div class={['app', { over }]}>
  <p class="unseen" role="status">{said}</p>
  <div class="kinds" role="tablist" aria-label="Kind of file" aria-orientation={wide.current ? 'vertical' : 'horizontal'} tabindex="-1" onkeydown={tabKeys} {@attach (node) => { void tabs.now; mark(node); }}>
    {#each names as tab}
      {const Icon = $derived(tabIcons[tab])}
      <button role="tab" id="tab-{tab}" aria-controls="editor" aria-selected={tabs.now === tab} tabindex={tabs.now === tab ? 0 : -1} onclick={() => go(tab)}
        {@attach (node) => { if (tabs.now === tab) node.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}><Icon size={20} strokeWidth={1.75} /><span>{tabNames[tab]}{#if count(tab)}<small>{` ${count(tab)}`}</small>{/if}</span></button>
    {/each}
  </div>
  <header>
    <h1>Media editor</h1>
    <CommandBar {mac} {choose} />
    <div class="actions">
    <button class="files" aria-label="Open files" title="Open files ({mac ? '⌘O' : 'Ctrl+O'})" onclick={choose}><FolderOpen size={17} strokeWidth={1.75} />Open</button>
    <button class="icon" aria-label="Settings" title="Settings and keyboard shortcuts" onclick={() => (tabs.panel = 'settings')}><SettingsIcon size={19} strokeWidth={1.75} /></button>
    </div>
  </header>
  <Settings bind:open={tabs.panel} {mac} />
  <Converting />
  <main bind:this={main}>{#if tabs.now === 'audio'}<AudioTab {choose} />{:else if tabs.now === 'text'}<TextTab {choose} />{:else if tabs.now === 'pdf'}<PdfTab {choose} />{:else if tabs.now === 'zip'}<ZipTab {choose} />{:else}{#key tabs.now}<PictureTab {choose} />{/key}{/if}</main>
</div>

<style>
  .app { display: grid; grid-template: 'top top' auto 'kinds main' minmax(0, 1fr) / 84px minmax(0, 1fr); height: 100dvh; }
  main { grid-area: main; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); min-width: 0; min-height: 0; }
  .over::after { content: 'Drop to open'; position: fixed; inset: 0; z-index: 3; display: grid; place-items: center; font-size: 24px; background: var(--panel); opacity: 0.92; border: 3px solid var(--accent); }
  header { grid-area: top; display: grid; grid-template-columns: 1fr minmax(0, 520px) 1fr; align-items: center; gap: 8px; background: var(--panel); border-bottom: 1px solid var(--line); padding: 7px 12px; min-width: 0; }
  .actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
  h1 { font-size: 15px; margin: 0; padding: 0 4px; white-space: nowrap; }
  /* The kinds of file lie on the ground colour, so they don't read as more tools of the rail beside them. */
  .kinds { grid-area: kinds; display: flex; flex-direction: column; overflow: auto; scrollbar-width: none; background: var(--stage); border-right: 1px solid var(--line); }
  .kinds button { position: relative; flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-height: 60px; padding: 6px 2px; border: 0; border-radius: 0; background: none; color: var(--soft); font-size: 13px; line-height: 1.2; white-space: nowrap; }
  .kinds button:hover { background: var(--hover); color: var(--text); }
  .kinds button[aria-selected='true'] { background: var(--panel); color: var(--text); font-weight: 600; }
  .kinds button[aria-selected='true']::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 3px; background: var(--text); }
  .kinds button:focus-visible { outline-offset: -2px; }
  .files { display: flex; align-items: center; gap: 7px; }
  small { color: var(--soft); font-weight: 400; font-variant-numeric: tabular-nums; }
  @media (max-width: 1099.98px) {
    .app { grid-template: 'kinds top' auto 'main main' minmax(0, 1fr) / minmax(0, 1fr) auto; }
    h1 { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
    .kinds { flex-direction: row; background: var(--panel); border-right: 0; border-bottom: 1px solid var(--line); }
    .kinds button { flex-direction: row; gap: 7px; min-height: 44px; padding: 8px 14px 6px; font-size: 14px; }
    .kinds button[aria-selected='true']::before { inset: auto 0 0; width: auto; height: 3px; background: var(--accent); }
    header { display: flex; padding-left: 8px; }
  }
  /* On phones the open files have the button to add more. */
  @media (max-width: 800px) { header { padding: 0 4px; } header, .actions { gap: 0; } .files, .kinds :global(svg) { display: none; } .kinds button { flex: 1 0 auto; padding-inline: 9px; } }
</style>
