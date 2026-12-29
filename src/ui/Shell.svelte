<script lang="ts" generics="T extends { id: string; name: string; short?: string; words: string[] }">
  import { tick, type Snippet } from 'svelte';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import { about } from './about';
  import { elsewhere } from './catalog';
  import { goTo } from './go-to';
  import { groups, usual } from './groups';
  import { toolIcons } from './icons';
  import { tabNames, tabs } from './tabs.svelte';
  import { search } from './tools';

  interface FileLine { id: string; name: string; note: string; thumb?: string }
  interface Props {
    /** What is being edited, such as "Image". */
    label: string;
    tools: T[]; tool: T['id']; used?: (id: T['id']) => boolean; /** Why a tool is no use for this file, to leave it out of the list. Search still finds it, and says why. */ off?: (id: T['id']) => string;
    files: FileLine[]; chosen: string | null; onselect: (id: string) => void; onclose: (id: string) => void;
    /** The button after the open files. */
    more: string; onmore: () => void;
    /** While nothing is open: what the button under the options says. The options can be set already. */
    waiting?: string;
    /** The name, size, undo and save of what is open, above it. */
    bar?: Snippet;
    work: Snippet; options: Snippet; action?: Snippet; notice?: Snippet;
  }
  let { label, tools, tool = $bindable(), used, off, files, chosen, onselect, onclose, more, onmore, waiting, bar, work, options, action, notice }: Props = $props();
  let query = $state(''), finder = $state<HTMLInputElement>();
  const all = $derived(tabs.list);
  /** Nothing is open and no tool was chosen, so there is only the start to show. */
  const home = $derived(!!waiting && !files.length && !tabs.picked[tabs.now]);
  // An opened file is what to look at, so the list makes room for it.
  const opened = $derived(files.length);
  $effect(() => { if (opened) { tabs.picked[tabs.now] = false; tabs.list = false; } });
  const found = $derived(search(query, tools)), others = $derived(elsewhere(query, tabs.now)), current = $derived(tools.find((t) => t.id === tool)!);
  const list = $derived(groups[tabs.now].map((g) => ({ ...g, tools: g.tools.filter((id) => !off?.(id as T['id'])) })).filter((g) => g.tools.length)), icons = $derived(toolIcons[tabs.now]);
  /** The usual tools, and the open one if it is another. */
  const near = $derived(usual[tabs.now].includes(tool) ? usual[tabs.now] : [...usual[tabs.now], tool]);
  const hidden = $derived(tools.some((t) => !near.includes(t.id) && used?.(t.id)));
  const byId = $derived(new Map<string, T>(tools.map((t) => [t.id, t])));
  function pick(id: T['id']) { tool = id; tabs.picked[tabs.now] = true; close(); }
  function close() { query = ''; tabs.list = false; }
  // On a phone the keyboard would cover the list, so there it waits for a tap.
  $effect(() => { if (all && finder && !matchMedia('(pointer: coarse)').matches) finder.focus(); });
  /** Each set of buttons is one stop for the Tab key. Arrows move inside it. */
  function walk(e: KeyboardEvent) {
    const buttons = [...(e.currentTarget as HTMLElement).querySelectorAll('button')], at = buttons.indexOf(e.target as HTMLButtonElement);
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    if (to < 0 && all) finder?.focus(); else buttons[to]?.focus();
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== '/' || (e.target as HTMLElement).matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])')) return;
    e.preventDefault();
    tabs.list = true;
    finder?.focus();
  }
  /** Keeps the keyboard where it was: on the file that takes the closed one's place. */
  async function closing(button: HTMLElement, id: string) {
    const strip = button.closest('.files')!, at = [...strip.querySelectorAll('.close')].indexOf(button);
    onclose(id);
    await tick();
    const left = document.querySelectorAll<HTMLElement>('.files .show');
    (left[Math.min(at, left.length - 1)] ?? document.querySelector<HTMLElement>('.start .main'))?.focus();
  }
</script>

{#snippet row(id: string, name: string, says: string, note: string, Icon: (typeof icons)[string], go: () => void, on = false)}
  <button class="row" data-tool={id} aria-current={on} onclick={go}><Icon size={18} strokeWidth={1.75} /><span>{name}<small>{says}</small></span>{#if note}<small>{note}</small>{/if}</button>
{/snippet}
{#snippet mark(on: boolean)}{#if on}<small class="used"><span class="unseen"> in use</span></small>{/if}{/snippet}

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && all) close(); else keys(e); }} />
<div class={['shell', { all, home }]} id="editor" role="tabpanel" aria-labelledby="tab-{tabs.now}">
  {#if !home}<a class="skip" href="#options" onclick={(e) => { e.preventDefault(); document.getElementById('options')!.focus(); }}>Skip to the options</a>{/if}
  {#if !home || all}
  <nav aria-label="Tools">
    {#if !home}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="rail" onkeydown={(e) => walk(e)}>
      {#each near as id (id)}
        {const t = $derived(byId.get(id)!)}
        {const Icon = $derived(icons[id])}
        <button data-tool={id} aria-current={tool === id} tabindex={tool === id ? 0 : -1} title={about[tabs.now][id]} onclick={() => pick(t.id)}>
          <Icon size={22} strokeWidth={1.75} />{#if t.short}<span aria-hidden="true">{t.short}</span><span class="unseen">{t.name}</span>{:else}<span>{t.name}</span>{/if}
          {@render mark(!!used?.(t.id))}
        </button>
      {/each}
      <button class="every" aria-expanded={all} title="Every tool, with what it does (press /)" onclick={() => { if (all) close(); else tabs.list = true; }}>{#if all}<X size={22} strokeWidth={1.75} />{:else}<LayoutGrid size={22} strokeWidth={1.75} />{/if}<span>All tools</span>{@render mark(hidden)}</button>
    </div>
    {/if}
    {#if all}
    <div class="list">
      <label class="finder"><Search size={16} /><input bind:this={finder} type="search" placeholder="Find a tool" aria-label="Find a tool" bind:value={query}
        onkeydown={(e) => { if (e.key === 'Enter' && found[0]) pick(found[0].tool.id); else if (e.key === 'Enter' && others[0]) goTo(others[0].tab, others[0].tool.id); if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector<HTMLElement>('.tools button')?.focus(); } }}></label>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="tools" aria-label="All tools" role="group" onkeydown={(e) => walk(e)}>
        {#if query}
          {#each found as { tool: t } (t.id)}{@render row(t.id, t.name, about[tabs.now][t.id], used?.(t.id) ? 'in use' : off?.(t.id) ?? '', icons[t.id], () => pick(t.id), tool === t.id)}
          {:else}{#if !others.length}<p class="soft">No tool matches “{query}”.</p>{/if}{/each}
          {#if others.length}
            <h2>In other tabs</h2>
            {#each others as { tab, tool: t } (tab + t.id)}{@render row(t.id, t.name, about[tab][t.id], tabNames[tab], toolIcons[tab][t.id], () => goTo(tab, t.id))}{/each}
          {/if}
        {:else}
          {#each list as g (g.id)}<h2>{g.name}</h2>{#each g.tools as id (id)}{@render row(id, byId.get(id)!.name, about[tabs.now][id], used?.(id as T['id']) ? 'in use' : '', icons[id], () => pick(id as T['id']), !home && tool === id)}{/each}{/each}
        {/if}
      </div>
    </div>
    {/if}
  </nav>
  {/if}

  {#if !home}
  <aside aria-label="Options" id="options" tabindex="-1">
    <header><h2>{current.name}</h2>{@render action?.()}</header>
    <div class={['options', { waiting }]}>
      {@render options()}
      {#if waiting}<div class="open"><button class="main" onclick={onmore}>{waiting}</button><p class="soft">What you set here is used on it.</p></div>{/if}
    </div>
  </aside>
  {/if}

  <section class="work" aria-label={label}>
    {#if bar}<header class="document">{@render bar()}</header>{/if}
    {@render work()}
    {@render notice?.()}
    {#if tabs.message}<p class="message" role="alert">{tabs.message} <button onclick={() => (tabs.message = '')}>Close</button></p>{/if}
    {#if files.length || tabs.opening}
      <div class="files" aria-label="Open files" role="group">
        {#each files as f (f.id)}
          <div class={['file', { selected: f.id === chosen }]} {@attach (node) => { if (f.id === chosen) node.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>
            <button class="show" aria-pressed={f.id === chosen} onclick={() => onselect(f.id)}>
              {#if f.thumb !== undefined}<img src={f.thumb} alt="">{/if}<span><b>{f.name}</b><small>{f.note}</small></span>
            </button>
            <button class="close" aria-label="Close {f.name}" title="Close" onclick={(e) => void closing(e.currentTarget, f.id)}><X size={16} /></button>
          </div>
        {/each}
        <button class="more" onclick={onmore}><Plus size={18} />{tabs.opening ? 'Opening…' : more}</button>
      </div>
    {/if}
  </section>
</div>

<style>
  .shell { position: relative; display: grid; grid-template: 'rail options work' minmax(0, 1fr) / 76px 320px minmax(0, 1fr); min-height: 0; }
  .shell.home { grid-template: 'work' minmax(0, 1fr) / minmax(0, 1fr); } .shell.home.all { grid-template: 'options work' minmax(0, 1fr) / 396px minmax(0, 1fr); }
  .skip { position: absolute; left: 8px; top: 6px; z-index: 2; clip-path: inset(50%); background: var(--panel); border: 1px solid var(--line); padding: 8px 14px; } .skip:focus { clip-path: none; } aside:focus { outline: none; }
  nav { display: contents; } .rail, .list, aside { background: var(--panel); min-height: 0; } .list, aside { border-right: 1px solid var(--line); }
  .rail { grid-area: rail; overflow: auto; scrollbar-width: none; border-right: 1px solid var(--line); padding: 6px 0; }
  .rail button { position: relative; display: grid; justify-items: center; align-content: start; gap: 4px; width: 100%; border: 0; border-radius: 0; background: none; text-align: center; font-size: 12px; line-height: 1.2; padding: 9px 2px 8px; color: var(--soft); }
  .rail button:hover { background: var(--hover); color: var(--text); } .rail button:focus-visible { outline-offset: -2px; }
  .rail button[aria-current='true'] { color: var(--accent); background: var(--hover); box-shadow: inset 3px 0 0 var(--accent); font-weight: 600; }
  .rail .every { border-top: 1px solid var(--line); margin-top: 6px; padding-top: 12px; } .rail .every[aria-expanded='true'] { color: var(--text); background: var(--hover); }
  .used { position: absolute; top: 6px; left: calc(50% + 12px); width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .list { grid-area: options; z-index: 1; display: flex; flex-direction: column; }
  .finder { position: relative; display: block; padding: 12px 12px 8px; } .finder input { width: 100%; padding-left: 32px; } .finder :global(svg) { position: absolute; left: 22px; top: 21px; color: var(--soft); pointer-events: none; }
  .tools { overflow: auto; flex: 1; min-height: 0; padding-bottom: 12px; }
  .tools h2 { font-size: 13px; font-weight: 600; margin: 16px 16px 4px; } .tools h2:first-child { margin-top: 6px; } .tools p { margin: 8px 16px; }
  .row { display: flex; gap: 12px; align-items: flex-start; width: 100%; text-align: left; border: 0; border-radius: 0; background: none; padding: 7px 16px; line-height: 1.35; } .row:hover { background: var(--hover); } .row span { flex: 1; min-width: 0; } .row :global(svg) { flex: none; color: var(--soft); margin-top: 1px; }
  .row[aria-current='true'] { background: var(--hover); box-shadow: inset 3px 0 0 var(--accent); } .row small { color: var(--soft); font-weight: 400; } .row span small { display: block; } .row:focus-visible { outline-offset: -2px; }

  aside { grid-area: options; display: flex; flex-direction: column; }
  aside header { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px 0; min-height: 44px; } aside h2 { font-size: 15px; margin: 0; }
  .options { padding: 10px 16px 16px; display: grid; gap: 16px; align-content: start; overflow: auto; flex: 1; } .options :global(p) { margin: 0; }
  .options :global(.apply), .open { border-top: 1px solid var(--line); padding: 14px 0 16px; margin-bottom: -16px; position: sticky; bottom: -16px; background: var(--panel); }
  .options :global(.apply) { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .options :global(.wide) { grid-column: 1 / -1; }
  .waiting :global(.apply) { display: none; } .open { display: grid; gap: 8px; }

  .work { grid-area: work; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .work :global(.message) { margin: 0; padding: 8px 12px; background: var(--panel); border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 12px; align-items: center; }
  .work :global(.empty) { margin: auto; padding: 24px; width: min(100%, 520px); } .work :global(.empty h2) { font-size: 26px; font-weight: 600; margin: 0 0 8px; } .work :global(.empty p) { margin: 0 0 16px; }
  .document { background: var(--panel); border-bottom: 1px solid var(--line); flex: none; }
  .document :global(p) { margin: 0; } .document :global(.line) { display: flex; align-items: center; gap: 8px; padding: 7px 12px; min-height: 52px; }
  .document :global(.about) { flex: 1; min-width: 0; padding-left: 4px; } .document :global(.about .result), .document :global(.name) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .document :global(.name) { font-weight: 600; } .document :global(input.name) { display: block; border-color: transparent; background: none; padding: 1px 5px; margin-left: -6px; width: min(100%, 340px); } .document :global(input.name:hover), .document :global(input.name:focus) { border-color: var(--edge); background: var(--field); } .document :global(input.name::placeholder) { color: var(--text); opacity: 1; }
  .document :global(.result) { font-size: 13px; font-variant-numeric: tabular-nums; } .document :global(.result b) { font-weight: 600; }
  .document :global(.notes) { padding: 6px 16px 8px; border-top: 1px solid var(--line); display: grid; gap: 4px; }
  .document :global(.busy) { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; white-space: nowrap; } .document :global(progress) { flex: 1; min-width: 40px; height: 6px; accent-color: var(--accent); }
  .document :global(.line > button:not(.icon)) { white-space: nowrap; } .document :global(.main) { min-width: 84px; }
  .document :global(.line > .format) { display: flex; align-items: center; gap: 4px; padding-right: 8px; }
  .options :global(.keep) { display: grid; gap: 6px; } .options :global(.keep legend) { margin-bottom: 6px; }
  .files { display: flex; overflow-x: auto; scrollbar-width: thin; background: var(--panel); border-top: 1px solid var(--line); flex: none; }
  .file { scroll-margin-right: 120px; display: flex; border-right: 1px solid var(--line); border-top: 3px solid transparent; flex: none; } .file.selected { border-top-color: var(--accent); }
  .show { display: flex; gap: 10px; align-items: center; border: 0; background: none; text-align: left; padding: 6px 4px 8px 10px; }
  .show img { width: 40px; height: 40px; object-fit: contain; background: var(--checks); } .show span { display: grid; width: 132px; }
  .show b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .show small { color: var(--soft); white-space: nowrap; }
  .close { min-width: 40px; border: 0; background: none; padding: 0 10px; color: var(--soft); display: grid; place-items: center; } .close:hover { color: inherit; }
  .more { display: flex; align-items: center; gap: 6px; flex: none; position: sticky; right: 0; border-width: 0 0 0 1px; border-radius: 0; background: var(--panel); padding: 0 18px; min-height: 44px; white-space: nowrap; margin-left: -1px; }

  /* On phones the picture is on top and the groups are at the bottom, under the thumb. */
  @media (max-width: 800px) {
    .shell { grid-template: 'work' minmax(180px, 1fr) 'options' minmax(0, 36dvh) 'rail' auto / minmax(0, 1fr); }
    .rail { display: flex; padding: 0; border-right: 0; border-top: 1px solid var(--line); } .rail button { flex: 1 0 58px; min-height: 54px; padding: 7px 2px; font-size: 11px; } .rail button[aria-current='true'] { box-shadow: inset 0 2px 0 var(--accent); }
    .rail .every { position: sticky; right: 0; background: var(--panel); border-top: 0; border-left: 1px solid var(--line); margin: 0; padding-top: 7px; }
    .list, aside { border-right: 0; }
    .shell.all, .shell.home.all { grid-template: 'options' minmax(0, 1fr) 'rail' auto / minmax(0, 1fr); } .all aside, .all .work { display: none; } .row { padding-block: 9px; }
    aside { border-top: 1px solid var(--line); } aside header { min-height: 36px; padding-top: 6px; } .options { padding: 6px 16px 12px; } .options :global(.apply), .open { padding: 8px 0 12px; margin-bottom: -12px; bottom: -12px; } .options:not(.waiting) :global(.apply) { display: flex; } .open p { display: none; } .options :global(.apply button) { flex: 1; }
    .document :global(.line) { padding: 4px 8px; gap: 4px; min-height: 46px; } .document :global(.main) { min-width: 64px; }
    .files:not(:has(.file + .file)) .show { padding-block: 0; } .files:not(:has(.file + .file)) .show small { display: none; } /* the bar above says it */ .files:not(:has(.file + .file)) .show img { display: none; } .files:not(:has(.file + .file)) .show span { width: 190px; }
  }
  /* Lying on its side, or zoomed far in: too low for all of it at once, so the whole editor scrolls. */
  @media (max-width: 800px) and (max-height: 520px) { .shell:not(.all) { overflow: auto; grid-template-rows: minmax(60dvh, auto) auto auto auto; } .options { overflow: visible; } .rail { position: sticky; bottom: 0; z-index: 2; } }
</style>
