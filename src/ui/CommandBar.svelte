<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import { act, find, start, undoLast, used, type Command } from './commands';
  import { readRequests } from '../lib/requests';
  import { tabs } from './tabs.svelte';

  /** One field at the top for everything the app can do: tools, edits, settings, actions and open files. */
  let { mac, choose }: { mac: boolean; choose: () => void } = $props();
  let query = $state(''), at = $state(0), asking = $state.raw<Command | null>(null), done = $state.raw<Command | null>(null);
  let box = $state<HTMLDialogElement>(), field = $state<HTMLInputElement>(), clear: ReturnType<typeof setTimeout> | undefined;
  const typed = $derived(query.trim());
  /** The groups to list. While a value is asked for, only what that value would do. */
  const groups = $derived.by(() => {
    if (!tabs.commands) return [];
    if (asking) { const c = typed ? readRequests(asking.ask!.say(typed)).map(act).find((c) => c !== null) : null; return c ? [{ name: '', list: [c] }] : []; }
    return typed ? [{ name: '', list: find(typed, mac, choose) }] : start(mac, choose);
  });
  const list = $derived(groups.flatMap((g) => g.list));
  // The first that can be used is ready for Enter.
  $effect(() => { const first = list.findIndex((c) => !c.off); at = Math.max(0, first); });
  $effect(() => { if (tabs.commands) document.getElementById(`command-${at}`)?.scrollIntoView({ block: 'nearest' }); });
  $effect(() => {
    if (!tabs.commands || !box || box.open) return;
    query = '';
    asking = null;
    box.showModal();
    field?.focus();
  });

  async function pick(c: Command | undefined) {
    if (!c || c.off) return;
    if (c.ask) { asking = c; query = ''; await tick(); field?.focus(); return; }
    used(asking ?? c);
    tabs.commands = false;
    box!.close();
    await c.run?.();
    done = c;
    clearTimeout(clear);
    clear = setTimeout(() => (done = null), 6000);
  }
  function keys(e: KeyboardEvent) {
    const next = ({ ArrowDown: at + 1, ArrowUp: at - 1 } as Record<string, number>)[e.key];
    if (next !== undefined) { e.preventDefault(); if (list.length) at = (next + list.length) % list.length; }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void pick(list[at]); }
    else if (e.key === 'Escape' && asking || (e.key === 'Backspace' && asking && !query)) { e.preventDefault(); asking = null; query = ''; }
  }
  const key = $derived(mac ? '⌘K' : 'Ctrl K');
</script>

<div class="holder">
  <button class="bar" aria-haspopup="dialog" aria-expanded={tabs.commands} aria-label="Search or type a command" title="Search or type a command ({key})" onclick={() => (tabs.commands = true)}>
    <Search size={16} strokeWidth={1.75} /><span>Search or type a command</span><kbd>{key}</kbd>
  </button>
  <!-- What was just done takes the field's place for a moment. -->
  <div class={['done', { on: done }]} role="status">{#if done}<Check size={16} /><span>{done.name}</span>{#if done.undo}<button aria-label="Undo that" onclick={() => { undoLast(); done = null; }}>Undo</button>{/if}{/if}</div>
</div>

<dialog bind:this={box} aria-label="Commands" onclose={() => { if (!box!.open) tabs.commands = false; /* it may be open again by now */ }} onclick={(e) => { if (e.target === box) box!.close(); }}>
  {#if tabs.commands}
  <div class="inside">
    <div class="field">
      {#if asking}{const Icon = $derived(asking.icon)}<Icon size={18} strokeWidth={1.75} /><b>{asking.name}</b>{:else}<Search size={22} strokeWidth={1.75} />{/if}
      <input bind:this={field} bind:value={query} type="text" role="combobox" aria-label={asking ? `${asking.name}, ${asking.ask!.hint}` : 'Search or type a command'} aria-expanded={list.length > 0} aria-controls="commands" aria-autocomplete="list" aria-activedescendant={list.length ? `command-${at}` : undefined}
        placeholder={asking ? asking.ask!.hint : 'Try “webp”, “under 500 kb” or “dark”'} autocomplete="off" autocapitalize="off" spellcheck="false" onkeydown={keys}>
      <button class="icon" aria-label="Close" onclick={() => box!.close()}><X size={18} /></button>
    </div>
    <div class={['list', { columns: groups.length > 1 }]} id="commands" role="listbox" aria-label="Commands">
      {#each groups as g, n (g.name)}
        {const before = $derived(groups.slice(0, n).reduce((sum, x) => sum + x.list.length, 0))}
        <div class="part" role="group" aria-label={g.name || undefined}>
        {#if g.name}<h2>{g.name}</h2>{/if}
        {#each g.list as c, i (c.id + c.name)}
          {const Icon = $derived(c.icon)}
          {const mine = $derived(before + i)}
          <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
          <div class={['row', { off: c.off }]} id="command-{mine}" role="option" aria-selected={mine === at} aria-disabled={!!c.off} tabindex="-1" onpointermove={() => { if (!c.off) at = mine; }} onclick={() => pick(c)}>
            <Icon size={18} strokeWidth={1.75} />
            <span class="name">{c.name}{#if c.ask}…{/if}{#if c.off || (c.note && typed)}<small>{c.off ?? c.note}</small>{/if}</span>
            {#if c.now}<span class="now">{c.now}</span>{/if}{#if c.keys}<kbd>{c.keys}</kbd>{/if}
          </div>
        {/each}
        </div>
      {/each}
    </div>
    {#if asking && typed && !list.length}<p class="none">That doesn’t fit here. Type {asking.ask!.hint}.</p>
    {:else if !asking && typed && !list.length}<p class="none">Nothing fits “{typed}”. Try a tool, a format or a size, such as “crop”, “mp4” or “1200 px”.</p>{/if}
    <p class="help" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>↵</kbd> {asking ? 'use it' : 'run'}</span><span><kbd>esc</kbd> {asking ? 'back' : 'close'}</span></p>
  </div>
  {/if}
</dialog>

<style>
  .holder { position: relative; min-width: 0; }
  .bar { display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px 0 12px; border-radius: 6px; color: var(--soft); text-align: left; } .bar span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .bar :global(svg) { flex: none; }
  kbd { font: inherit; font-size: 12px; color: var(--soft); white-space: nowrap; }
  .done { position: absolute; inset: 0; display: none; align-items: center; gap: 8px; padding: 0 4px 0 12px; border: 1px solid var(--edge); border-radius: 6px; background: var(--panel); } .done.on { display: flex; }
  .done span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .done :global(svg) { flex: none; color: var(--accent); } .done button { border: 0; background: none; color: var(--accent); padding: 2px 8px; }

  /* Open, it is a sheet over the full width of the window. Everything in it lines up with one centred column. */
  dialog { --side: max(24px, calc(50% - 440px)); position: fixed; inset: 0 0 auto; width: 100%; max-width: none; max-height: 100dvh; margin: 0; padding: 0; border: 0; border-bottom: 1px solid var(--edge); background: var(--panel); color: inherit; box-shadow: 0 16px 40px #0003; overflow: hidden; }
  dialog::backdrop { background: #0005; }
  .inside { display: flex; flex-direction: column; max-height: min(680px, 100dvh); }
  .field { display: flex; align-items: center; gap: 14px; padding: 12px var(--side); border-bottom: 1px solid var(--line); } .field > :global(svg) { flex: none; color: var(--soft); } .field b { font-size: 20px; font-weight: 600; white-space: nowrap; }
  .field input { flex: 1; min-width: 0; border: 0; background: none; padding: 8px 0; font-size: 22px; } .field input:focus { outline: none; }
  .list { overflow: auto; padding: 14px calc(var(--side) - 12px); min-height: 0; } .list:empty { display: none; }
  .columns { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 0 20px; align-items: start; }
  h2 { font-size: 13px; font-weight: 600; margin: 0 12px 6px; }
  .row { display: flex; align-items: center; gap: 14px; padding: 9px 12px; min-height: 42px; border-radius: 4px; cursor: pointer; scroll-margin: 14px; } .row > :global(svg) { flex: none; color: var(--soft); }
  .row[aria-selected='true'] { background: var(--hover); } .row[aria-selected='true'] > :global(svg) { color: var(--accent); }
  .name { flex: 1; min-width: 0; overflow-wrap: anywhere; } small { display: block; color: var(--soft); } .now { color: var(--soft); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .off { cursor: default; color: var(--soft); }
  .none { margin: 0; padding: 18px var(--side); color: var(--soft); }
  .help { display: flex; gap: 22px; margin: 0; padding: 10px var(--side); border-top: 1px solid var(--line); color: var(--soft); font-size: 12px; } .help kbd { margin-right: 4px; }
  @media (pointer: coarse) { .help { display: none; } }
  /* Too little room for the words beside the kinds of file, so only the icon stays. */
  @media (max-width: 1099.98px) { .bar { width: 38px; padding: 0; justify-content: center; border-color: transparent; background: none; } .bar span, .bar kbd { display: none; } .done.on { position: fixed; inset: 0 0 auto; height: 45px; border-width: 0 0 1px; border-radius: 0; padding: 0 8px 0 16px; z-index: 3; } }
  @media (max-width: 800px) { dialog { --side: 16px; } .inside { max-height: 100dvh; } .field { gap: 10px; padding-block: 6px; } .field input { font-size: 17px; } .field b { font-size: 16px; } .columns { grid-auto-flow: row; grid-template-columns: minmax(0, 1fr); row-gap: 14px; } .list { padding-inline: 4px; } }
</style>
