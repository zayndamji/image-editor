<script lang="ts" generics="T extends { id: string; name: string; group: string; words: string[] }">
  import type { Snippet } from 'svelte';
  import { elsewhere } from './catalog';
  import { goTo } from './go-to';
  import { tabNames, tabs } from './tabs.svelte';
  import { search } from './tools';

  interface FileLine { id: string; name: string; note: string; thumb?: string }
  interface Props {
    /** What is being edited, such as "Image". */
    label: string;
    tools: T[]; tool: T['id']; used?: (id: T['id']) => boolean;
    files: FileLine[]; chosen: string | null; onselect: (id: string) => void; onclose: (id: string) => void;
    /** The button after the open files. */
    more: string; onmore: () => void; opening: number;
    /** Without files there are no options to show, so what to open gets the room. */
    bare?: boolean;
    work: Snippet; options: Snippet; action?: Snippet; notice?: Snippet; footer?: Snippet;
  }
  let { label, tools, tool = $bindable(), used, files, chosen, onselect, onclose, more, onmore, opening, bare = false, work, options, action, notice, footer }: Props = $props();
  let query = $state(''), all = $state(false), finder: HTMLInputElement;
  const found = $derived(search(query, tools)), others = $derived(elsewhere(query, tabs.now)), current = $derived(tools.find((t) => t.id === tool)!);
  function pick(id: T['id']) { tool = id; query = ''; all = false; }
  /** The list is one stop for the Tab key. Arrows move inside it, and Enter chooses. */
  function walk(e: KeyboardEvent) {
    const list = [...(e.currentTarget as HTMLElement).querySelectorAll('button')], at = list.indexOf(e.target as HTMLButtonElement);
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    if (to < 0) finder.focus(); else list[to]?.focus();
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== '/' || (e.target as HTMLElement).matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])')) return;
    e.preventDefault();
    finder.focus();
  }
</script>

<svelte:window onkeydown={keys} />
<div class={['shell', { bare, all }]} id="editor" role="tabpanel" aria-labelledby="tab-{tabs.now}">
  {#if !bare}<a class="skip" href="#options" onclick={(e) => { e.preventDefault(); document.getElementById('options')!.focus(); }}>Skip to the options</a>{/if}
  <nav aria-label="Tools">
    <button class="pick" aria-expanded={all} onclick={() => { all = !all; query = ''; }}><b>{current.name}</b><span>{all ? 'Close' : 'All tools'}</span></button>
    <input bind:this={finder} type="search" placeholder="Find a tool" aria-label="Find a tool" bind:value={query}
      onkeydown={(e) => { if (e.key === 'Enter' && found[0]) pick(found[0].tool.id); else if (e.key === 'Enter' && others[0]) goTo(others[0].tab, others[0].tool.id); if (e.key === 'Escape') query = ''; if (e.key === 'ArrowDown') { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLElement).querySelector('button')?.focus(); } }}>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="tools" onkeydown={walk}>
      {#each found as { tool: t, word }, i (t.id)}
        {#if !query && t.group !== found[i - 1]?.tool.group}<h2>{t.group}</h2>{/if}
        <button aria-current={tool === t.id} tabindex={query || all || tool === t.id ? 0 : -1} onclick={() => pick(t.id)}>
          <span>{t.name}{#if word}<small>{word}</small>{/if}</span>
          {#if used?.(t.id)}<small>in use</small>{/if}
        </button>
      {:else}{#if !others.length}<p class="soft">No tool matches “{query}”.</p>{/if}{/each}
      {#if others.length}
        <h2>In other tabs</h2>
        {#each others as { tab, tool: t, word } (tab + t.id)}
          <button onclick={() => goTo(tab, t.id)}><span>{t.name}{#if word}<small>{word}</small>{/if}</span><small>{tabNames[tab]}</small></button>
        {/each}
      {/if}
      {#if all && !query}<h2>This editor</h2><button onclick={() => { all = false; tabs.panel = 'settings'; }}>Settings</button>{/if}
    </div>
  </nav>

  <section class="work" aria-label={label}>
    {@render work()}
    {@render notice?.()}
    {#if tabs.message}<p class="message" role="alert">{tabs.message} <button onclick={() => (tabs.message = '')}>Close</button></p>{/if}
    {#if files.length || opening}
      <div class="files" aria-label="Open files">
        {#each files as f (f.id)}
          <div class={['file', { selected: f.id === chosen }]} {@attach (node) => { if (f.id === chosen) node.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>
            <button class="show" aria-pressed={f.id === chosen} onclick={() => onselect(f.id)}>
              {#if f.thumb !== undefined}<img src={f.thumb} alt="">{/if}<span><b>{f.name}</b><small>{f.note}</small></span>
            </button>
            <button class="close" aria-label="Close {f.name}" onclick={() => onclose(f.id)}>×</button>
          </div>
        {/each}
        <button class="more" onclick={onmore}>{opening ? 'Opening…' : more}</button>
      </div>
    {/if}
  </section>

  {#if !bare}<aside aria-label="Options" id="options" tabindex="-1">
    <header><h2>{current.name}</h2>{@render action?.()}</header>
    <div class="options">{@render options()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </aside>{/if}
</div>

<style>
  .shell { display: grid; grid-template-columns: 212px minmax(0, 1fr) 288px; min-height: 0; }
  .skip { position: absolute; left: 8px; top: 6px; z-index: 2; clip-path: inset(50%); background: var(--panel); border: 1px solid var(--line); padding: 8px 14px; } .skip:focus { clip-path: none; } aside:focus { outline: none; }
  .shell { position: relative; } .shell.bare { grid-template-columns: 212px minmax(0, 1fr); } .pick { display: none; }
  nav, aside { background: var(--panel); display: flex; flex-direction: column; min-height: 0; }
  nav { border-right: 1px solid var(--line); } aside { border-left: 1px solid var(--line); }
  nav input { margin: 12px 14px 4px; }
  .tools { overflow: auto; padding-bottom: 12px; }
  .tools h2 { font-size: 12px; font-weight: 400; color: var(--soft); margin: 14px 14px 4px 17px; }
  .tools button { display: flex; justify-content: space-between; align-items: baseline; width: 100%; text-align: left; border: 0; background: none; padding: 6px 14px; border-left: 3px solid transparent; }
  .tools button:hover { background: var(--hover); }
  .tools button[aria-current='true'] { border-left-color: var(--accent); background: var(--hover); font-weight: 600; }
  .tools small { color: var(--soft); font-weight: 400; } .tools span small { display: block; } .tools p { margin: 8px 14px; }
  .work { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .work :global(.message) { margin: 0; padding: 8px 12px; background: var(--panel); border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 12px; align-items: center; }
  .work :global(.empty) { margin: auto; padding: 24px; width: min(100%, 520px); }
  .work :global(.empty h2) { font-size: 26px; font-weight: 600; margin: 0 0 8px; letter-spacing: -0.01em; } .work :global(.empty p) { margin: 0 0 16px; }
  .files { display: flex; overflow-x: auto; scrollbar-width: thin; background: var(--panel); border-top: 1px solid var(--line); flex: none; }
  .file { scroll-margin-right: 120px; display: flex; border-right: 1px solid var(--line); border-top: 3px solid transparent; flex: none; } .file.selected { border-top-color: var(--accent); }
  .show { display: flex; gap: 10px; align-items: center; border: 0; background: none; text-align: left; padding: 6px 4px 8px 10px; }
  .show img { width: 40px; height: 40px; object-fit: contain; background: var(--checks); } .show span { display: grid; width: 132px; }
  .show b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .show small { color: var(--soft); white-space: nowrap; }
  .close { border: 0; background: none; padding: 0 10px; color: var(--soft); font-size: 17px; } .close:hover { color: inherit; }
  .more { flex: none; position: sticky; right: 0; border-width: 0 0 0 1px; border-radius: 0; background: var(--panel); padding: 0 18px; min-height: 44px; white-space: nowrap; margin-left: -1px; }
  aside header { display: flex; justify-content: space-between; align-items: center; padding: 0 16px; min-height: 49px; border-bottom: 1px solid var(--line); } aside h2 { font-size: 15px; margin: 0; }
  .options { padding: 16px; display: grid; gap: 16px; align-content: start; overflow: auto; flex: 1; } .options :global(p) { margin: 0; }
  .options :global(.apply) { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; border-top: 1px solid var(--line); padding: 14px 0 16px; margin-bottom: -16px; position: sticky; bottom: -16px; background: var(--panel); } .options :global(.wide) { grid-column: 1 / -1; }
  footer { border-top: 1px solid var(--line); padding: 12px 16px 16px; display: grid; gap: 10px; } footer :global(p) { margin: 0; }
  footer :global(.result b) { font-size: 22px; font-weight: 600; margin-right: 6px; font-variant-numeric: tabular-nums; }
  footer :global(.row) { display: flex; gap: 6px; } footer :global(.row .main) { flex: 1; }
  footer :global(.row.stop) { align-items: center; } footer :global(progress) { width: 100%; height: 6px; accent-color: var(--accent); }
  @media (max-width: 800px) {
    .shell { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(180px, 1fr) minmax(0, 44dvh); }
    .shell.bare { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); } .bare .work { overflow: auto; }
    nav { border: 0; border-bottom: 1px solid var(--line); }
    .pick { display: flex; justify-content: space-between; align-items: center; border: 0; border-radius: 0; background: none; padding: 10px 16px; min-height: 44px; } .pick b { font-weight: 600; } .pick span { color: var(--accent); }
    nav input, .tools { display: none; } nav input { margin: 4px 16px 8px; }
    .shell.all { grid-template-rows: minmax(0, 1fr); } .all > :not(nav) { display: none; } .all nav input { display: block; } .all .tools { display: block; padding-bottom: 24px; } .all .tools button { padding-block: 11px; }
    aside { border: 0; border-top: 1px solid var(--line); } .show span { width: 110px; }
    aside header { min-height: 40px; justify-content: flex-end; } aside header:not(:has(button)) { display: none; } aside h2 { display: none; } /* the bar above has the name */
    .options { padding: 12px 16px; } .options :global(.apply) { display: flex; padding: 8px 0 12px; margin-bottom: -12px; bottom: -12px; } .options :global(.apply button) { flex: 1; } footer { padding: 8px 16px 12px; gap: 6px 10px; display: flex; flex-wrap: wrap; align-items: center; } footer > :global(*) { flex: 1 1 100%; } footer :global(.all) { padding: 4px; }
    footer :global(.result) { flex: 1 1 0; min-width: 90px; line-height: 1.25; } footer :global(.result b) { font-size: 17px; display: block; } footer :global(.result br), footer :global(.result .soft), footer :global(.idle) { display: none; } footer :global(.result + .row), footer :global(.result ~ .row) { flex: 0 0 auto; } footer :global(.row .main) { min-width: 84px; } footer :global(.row button) { padding-inline: 8px; }
    .files:not(:has(.file + .file)) .show { padding-block: 4px; } .files:not(:has(.file + .file)) .show img { display: none; } .files:not(:has(.file + .file)) .show span { width: 190px; }
  }
</style>
