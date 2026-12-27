<script lang="ts" generics="T extends { id: string; name: string; short?: string; words: string[] }">
  import { tick, type Snippet } from 'svelte';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import { elsewhere } from './catalog';
  import { goTo } from './go-to';
  import { groupOf, groups } from './groups';
  import { groupIcons, toolIcons } from './icons';
  import { tabNames, tabs } from './tabs.svelte';
  import { search } from './tools';

  interface FileLine { id: string; name: string; note: string; thumb?: string }
  interface Props {
    /** What is being edited, such as "Image". */
    label: string;
    tools: T[]; tool: T['id']; used?: (id: T['id']) => boolean; /** Why a tool is no use for this file, to grey it. */ off?: (id: T['id']) => string;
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
  let query = $state(''), all = $state(false), finder: HTMLInputElement;
  const found = $derived(search(query, tools)), others = $derived(elsewhere(query, tabs.now)), current = $derived(tools.find((t) => t.id === tool)!);
  const list = $derived(groups[tabs.now]), group = $derived(groupOf(tabs.now, tool)), icons = $derived(toolIcons[tabs.now]);
  const byId = $derived(new Map<string, T>(tools.map((t) => [t.id, t])));
  /** The tool each group was left at, to return to. */
  const last: Record<string, T['id']> = {};
  $effect(() => { last[group.id] = tool; });
  function pick(id: T['id']) { tool = id; query = ''; all = false; }
  function openGroup(g: (typeof list)[number]) { if (g === group) { query = ''; all = false; } else pick(last[g.id] ?? g.tools[0]); }
  /** Each set of buttons is one stop for the Tab key. Arrows move inside it, `across` being how many make a row. */
  function walk(e: KeyboardEvent, across: number) {
    const buttons = [...(e.currentTarget as HTMLElement).querySelectorAll('button')], at = buttons.indexOf(e.target as HTMLButtonElement);
    const to = ({ ArrowDown: at + across, ArrowUp: at - across, ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    if (to < 0 && query) finder.focus(); else buttons[to]?.focus();
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== '/' || (e.target as HTMLElement).matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])')) return;
    e.preventDefault();
    find();
  }
  /** Keeps the keyboard where it was: on the file that takes the closed one's place. */
  async function closing(button: HTMLElement, id: string) {
    const strip = button.closest('.files')!, at = [...strip.querySelectorAll('.close')].indexOf(button);
    onclose(id);
    await tick();
    const left = document.querySelectorAll<HTMLElement>('.files .show');
    (left[Math.min(at, left.length - 1)] ?? document.querySelector<HTMLElement>('.start .main'))?.focus();
  }
  function find() { all = matchMedia('(max-width: 800px)').matches; requestAnimationFrame(() => finder.focus()); }
</script>

{#snippet row(t: { id: string; name: string }, word: string, note: string, Icon: (typeof icons)[string], go: () => void, on = false)}
  <button class="row" aria-current={on} onclick={go}><Icon size={18} strokeWidth={1.75} /><span>{t.name}{#if word}<small>{word}</small>{/if}</span>{#if note}<small>{note}</small>{/if}</button>
{/snippet}
{#snippet mark(on: boolean)}{#if on}<small class="used"><span class="unseen"> in use</span></small>{/if}{/snippet}
{#snippet tile(t: T)}
  {const Icon = $derived(icons[t.id])}
  {const why = $derived(off?.(t.id) ?? '')}
  <button class={['tile', { dim: why }]} aria-current={tool === t.id} tabindex={tool === t.id ? 0 : -1} title={why ? `${t.name}, ${why}` : t.name} onclick={() => pick(t.id)}>
    <Icon size={20} strokeWidth={1.75} />
    {#if t.short}<span aria-hidden="true">{t.short}</span><span class="unseen">{t.name}</span>{:else}<span>{t.name}</span>{/if}
    {@render mark(!!used?.(t.id))}
  </button>
{/snippet}

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && all) { all = false; query = ''; } else keys(e); }} />
<div class={['shell', { all }]} id="editor" role="tabpanel" aria-labelledby="tab-{tabs.now}">
  <a class="skip" href="#options" onclick={(e) => { e.preventDefault(); document.getElementById('options')!.focus(); }}>Skip to the options</a>
  <nav aria-label="Tools">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="rail" onkeydown={(e) => walk(e, 1)}>
      {#each list as g (g.id)}
        {const Icon = $derived(groupIcons[g.id])}
        <button aria-pressed={g === group} tabindex={g === group ? 0 : -1} onclick={() => openGroup(g)}>
          <Icon size={22} strokeWidth={1.75} /><span>{g.name}</span>
          {@render mark(g.tools.some((id) => used?.(id)))}
        </button>
      {/each}
      <button class="search" tabindex="-1" aria-expanded={all} onclick={() => { if (all) { all = false; query = ''; } else { all = true; } }}>{#if all}<X size={22} strokeWidth={1.75} /><span>Close</span>{:else}<Search size={22} strokeWidth={1.75} /><span>All tools</span>{/if}</button>
    </div>
    <label class="finder"><Search size={16} /><input bind:this={finder} type="search" placeholder="Find a tool" aria-label="Find a tool" bind:value={query}
      onkeydown={(e) => { if (e.key === 'Enter' && found[0]) pick(found[0].tool.id); else if (e.key === 'Enter' && others[0]) goTo(others[0].tab, others[0].tool.id); if (e.key === 'Escape') { query = ''; all = false; } if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector<HTMLElement>('.tools button')?.focus(); } }}></label>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class={['tools', { tiles: !query && !all }]} aria-label={group.name} role="group" onkeydown={(e) => walk(e, query || all ? 1 : 4)}>
      {#if query}
        {#each found as { tool: t, word } (t.id)}{@render row(t, word, used?.(t.id) ? 'in use' : '', icons[t.id], () => pick(t.id), tool === t.id)}
        {:else}{#if !others.length}<p class="soft">No tool matches “{query}”.</p>{/if}{/each}
        {#if others.length}
          <h2>In other tabs</h2>
          {#each others as { tab, tool: t, word } (tab + t.id)}{@render row(t, word, tabNames[tab], toolIcons[tab][t.id], () => goTo(tab, t.id))}{/each}
        {/if}
      {:else if all}
        {#each list as g (g.id)}<h2>{g.name}</h2>{#each g.tools as id (id)}{@render row(byId.get(id)!, '', used?.(id) ? 'in use' : '', icons[id], () => pick(id), tool === id)}{/each}{/each}
      {:else}{#each group.tools as id (id)}{@render tile(byId.get(id)!)}{/each}{/if}
    </div>
  </nav>

  <aside aria-label="Options" id="options" tabindex="-1">
    <header><h2>{current.name}</h2>{@render action?.()}</header>
    <div class={['options', { waiting }]}>
      {@render options()}
      {#if waiting}<div class="open"><button class="main" onclick={onmore}>{waiting}</button><p class="soft">What you set here is used on it.</p></div>{/if}
    </div>
  </aside>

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
  .shell { position: relative; display: grid; grid-template: 'rail finder work' auto 'rail tools work' auto 'rail options work' minmax(0, 1fr) / 76px 320px minmax(0, 1fr); min-height: 0; }
  .skip { position: absolute; left: 8px; top: 6px; z-index: 2; clip-path: inset(50%); background: var(--panel); border: 1px solid var(--line); padding: 8px 14px; } .skip:focus { clip-path: none; } aside:focus { outline: none; }
  nav { display: contents; } .rail, .finder, .tools, aside { background: var(--panel); min-height: 0; } .finder, .tools, aside { border-right: 1px solid var(--line); }
  .rail { grid-area: rail; overflow: auto; scrollbar-width: none; border-right: 1px solid var(--line); padding: 6px 0; }
  .rail button, .tile { position: relative; display: grid; justify-items: center; align-content: start; gap: 4px; border: 0; background: none; text-align: center; font-size: 12px; line-height: 1.2; }
  .rail button { width: 100%; border-radius: 0; padding: 9px 2px 8px; color: var(--soft); } .rail .search { display: none; }
  .rail button:hover, .tile:hover { background: var(--hover); color: var(--text); }
  .rail button[aria-pressed='true'] { color: var(--accent); background: var(--hover); box-shadow: inset 3px 0 0 var(--accent); font-weight: 600; }
  .rail button:focus-visible { outline-offset: -2px; }
  .finder { grid-area: finder; position: relative; display: block; padding: 12px 12px 8px; } .finder input { width: 100%; padding-left: 32px; } .finder :global(svg) { position: absolute; left: 22px; top: 21px; color: var(--soft); pointer-events: none; }
  .tools { grid-area: tools; overflow: auto; padding: 0 8px 8px; } .tools:not(.tiles) { grid-row: 2 / 4; z-index: 1; padding: 0 0 12px; }
  .tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-content: start; border-bottom: 1px solid var(--line); }
  .tile { padding: 9px 0 8px; border-radius: 6px; white-space: nowrap; min-width: 0; } .tile[aria-current='true'] { background: var(--hover); color: var(--accent); font-weight: 600; } .tile.dim:not([aria-current='true']) { color: var(--soft); opacity: 0.55; }
  .used { position: absolute; top: 6px; left: calc(50% + 12px); width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .tools h2 { font-size: 12px; font-weight: 400; color: var(--soft); margin: 14px 16px 4px; } .tools p { margin: 8px 16px; }
  .row { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; border: 0; border-radius: 0; background: none; padding: 7px 16px; } .row:hover { background: var(--hover); } .row span { flex: 1; } .row :global(svg) { flex: none; color: var(--soft); }
  .row[aria-current='true'] { background: var(--hover); font-weight: 600; box-shadow: inset 3px 0 0 var(--accent); } .row small { color: var(--soft); font-weight: 400; } .row span small { display: block; } .row:focus-visible { outline-offset: -2px; }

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
  .files { display: flex; overflow-x: auto; scrollbar-width: thin; background: var(--panel); border-top: 1px solid var(--line); flex: none; }
  .file { scroll-margin-right: 120px; display: flex; border-right: 1px solid var(--line); border-top: 3px solid transparent; flex: none; } .file.selected { border-top-color: var(--accent); }
  .show { display: flex; gap: 10px; align-items: center; border: 0; background: none; text-align: left; padding: 6px 4px 8px 10px; }
  .show img { width: 40px; height: 40px; object-fit: contain; background: var(--checks); } .show span { display: grid; width: 132px; }
  .show b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .show small { color: var(--soft); white-space: nowrap; }
  .close { min-width: 40px; border: 0; background: none; padding: 0 10px; color: var(--soft); display: grid; place-items: center; } .close:hover { color: inherit; }
  .more { display: flex; align-items: center; gap: 6px; flex: none; position: sticky; right: 0; border-width: 0 0 0 1px; border-radius: 0; background: var(--panel); padding: 0 18px; min-height: 44px; white-space: nowrap; margin-left: -1px; }

  /* On phones the picture is on top and the groups are at the bottom, under the thumb. */
  @media (max-width: 800px) {
    .shell { grid-template: 'work' minmax(180px, 1fr) 'tools' auto 'options' minmax(0, 30dvh) 'rail' auto / minmax(0, 1fr); }
    .rail { display: flex; padding: 0; border-right: 0; border-top: 1px solid var(--line); } .rail button { flex: 1 0 58px; min-height: 54px; padding: 7px 2px; font-size: 11px; } .rail button[aria-pressed='true'] { box-shadow: inset 0 2px 0 var(--accent); } .rail .search { display: grid; }
    .finder { display: none; } .finder, .tools, aside { border-right: 0; }
    .tiles { display: flex; overflow-x: auto; scrollbar-width: none; padding: 0 4px; border: 0; border-top: 1px solid var(--line); } .tile { flex: 1 0 76px; padding: 7px 0 6px; }
    .shell.all { grid-template: 'finder' auto 'tools' minmax(0, 1fr) 'rail' auto / minmax(0, 1fr); } .all .finder { display: block; } .all .tools { grid-area: tools; } .all aside, .all .work { display: none; } .row { padding-block: 11px; }
    aside { border-top: 1px solid var(--line); } aside header { min-height: 36px; padding-top: 6px; } .options { padding: 6px 16px 12px; } .options :global(.apply), .open { padding: 8px 0 12px; margin-bottom: -12px; bottom: -12px; } .options:not(.waiting) :global(.apply) { display: flex; } .open p { display: none; } .options :global(.apply button) { flex: 1; }
    .document :global(.line) { padding: 4px 8px; gap: 4px; min-height: 46px; } .document :global(.main) { min-width: 64px; }
    .files:not(:has(.file + .file)) .show { padding-block: 0; } .files:not(:has(.file + .file)) .show small { display: none; } /* the bar above says it */ .files:not(:has(.file + .file)) .show img { display: none; } .files:not(:has(.file + .file)) .show span { width: 190px; }
  }
  /* Lying on its side, or zoomed far in: too low for all of it at once, so the whole editor scrolls. */
  @media (max-width: 800px) and (max-height: 520px) { .shell:not(.all) { overflow: auto; grid-template-rows: minmax(60dvh, auto) auto auto auto; } .options { overflow: visible; } .rail { position: sticky; bottom: 0; z-index: 2; } }
</style>
