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
  let query = $state(''), at = $state(0), left = $state(0), wide = $state(620), asking = $state.raw<Command | null>(null), done = $state.raw<Command | null>(null);
  let box = $state<HTMLDialogElement>(), bar = $state<HTMLButtonElement>(), field = $state<HTMLInputElement>(), clear: ReturnType<typeof setTimeout> | undefined;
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
    // Right over the field it grows out of, as far as the window allows.
    const r = bar?.getBoundingClientRect(), room = innerWidth;
    wide = Math.min(620, room - 16);
    left = Math.max(8, Math.min(room - wide - 8, r && r.width > 60 ? r.left + r.width / 2 - wide / 2 : (room - wide) / 2));
    query = '';
    asking = null;
    box.showModal();
    field?.focus();
  });

  async function pick(c: Command | undefined) {
    if (!c || c.off) return;
    if (c.ask) { asking = c; query = ''; await tick(); field?.focus(); return; }
    used(asking ?? c);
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
  <button class="bar" bind:this={bar} aria-haspopup="dialog" aria-expanded={tabs.commands} aria-label="Search or type a command" title="Search or type a command ({key})" onclick={() => (tabs.commands = true)}>
    <Search size={16} strokeWidth={1.75} /><span>Search or type a command</span><kbd>{key}</kbd>
  </button>
  <!-- What was just done takes the field's place for a moment. -->
  <div class={['done', { on: done }]} role="status">{#if done}<Check size={16} /><span>{done.name}</span>{#if done.undo}<button aria-label="Undo that" onclick={() => { undoLast(); done = null; }}>Undo</button>{/if}{/if}</div>
</div>

<dialog bind:this={box} aria-label="Commands" style:left="{left}px" style:width="{wide}px" onclose={() => (tabs.commands = false)} onclick={(e) => { if (e.target === box) box!.close(); }}>
  {#if tabs.commands}
  <div class="inside">
    <div class="field">
      {#if asking}{const Icon = $derived(asking.icon)}<Icon size={18} strokeWidth={1.75} /><b>{asking.name}</b>{:else}<Search size={18} strokeWidth={1.75} />{/if}
      <input bind:this={field} bind:value={query} type="text" role="combobox" aria-label={asking ? `${asking.name}, ${asking.ask!.hint}` : 'Search or type a command'} aria-expanded={list.length > 0} aria-controls="commands" aria-autocomplete="list" aria-activedescendant={list.length ? `command-${at}` : undefined}
        placeholder={asking ? asking.ask!.hint : 'Try “webp”, “under 500 kb” or “dark”'} autocomplete="off" autocapitalize="off" spellcheck="false" onkeydown={keys}>
      <button class="icon" aria-label="Close" onclick={() => box!.close()}><X size={18} /></button>
    </div>
    <div class="list" id="commands" role="listbox" aria-label="Commands">
      {#each groups as g, n (g.name)}
        {const before = $derived(groups.slice(0, n).reduce((sum, x) => sum + x.list.length, 0))}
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
      {/each}
    </div>
    {#if asking && typed && !list.length}<p class="none">That doesn’t fit here. Type {asking.ask!.hint}.</p>
    {:else if !asking && typed && !list.length}<p class="none">Nothing fits “{typed}”. Try a tool, a format or a size, such as “crop”, “mp4” or “1200 px”.</p>{/if}
    <p class="help" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>↵</kbd> {asking ? 'use it' : 'run'}</span><span><kbd>esc</kbd> {asking ? 'back' : 'close'}</span></p>
  </div>
  {/if}
</dialog>

<style>
  .holder { position: relative; flex: 0 1 380px; min-width: 40px; margin: 0 auto; }
  .bar { display: flex; align-items: center; gap: 8px; width: 100%; height: 30px; padding: 0 8px 0 10px; color: var(--soft); text-align: left; } .bar span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .bar :global(svg) { flex: none; }
  kbd { font: inherit; font-size: 12px; color: var(--soft); white-space: nowrap; }
  .done { position: absolute; inset: 0; display: none; align-items: center; gap: 8px; padding: 0 4px 0 10px; border: 1px solid var(--edge); border-radius: 4px; background: var(--panel); } .done.on { display: flex; }
  .done span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .done :global(svg) { flex: none; color: var(--accent); } .done button { border: 0; background: none; color: var(--accent); padding: 2px 8px; }

  dialog { position: fixed; top: 6px; margin: 0; padding: 0; max-width: none; max-height: calc(100dvh - 12px); border: 1px solid var(--edge); border-radius: 8px; background: var(--panel); color: inherit; box-shadow: 0 12px 32px #0004; overflow: hidden; }
  dialog::backdrop { background: #0003; }
  .inside { display: flex; flex-direction: column; max-height: min(560px, calc(100dvh - 14px)); }
  .field { display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 16px; border-bottom: 1px solid var(--line); } .field :global(svg) { flex: none; color: var(--soft); } .field b { font-weight: 600; white-space: nowrap; }
  .field input { flex: 1; min-width: 0; border: 0; background: none; padding: 8px 0; font-size: 16px; } .field input:focus { outline: none; }
  .list { overflow: auto; padding: 6px 0; min-height: 0; } .list:empty { display: none; }
  h2 { font-size: 12px; font-weight: 400; color: var(--soft); margin: 8px 16px 4px; }
  .row { display: flex; align-items: center; gap: 12px; padding: 8px 16px; min-height: 38px; cursor: pointer; } .row > :global(svg) { flex: none; color: var(--soft); }
  .row[aria-selected='true'] { background: var(--hover); box-shadow: inset 3px 0 0 var(--accent); } .row[aria-selected='true'] > :global(svg) { color: var(--accent); }
  .name { flex: 1; min-width: 0; overflow-wrap: anywhere; } small { display: block; color: var(--soft); } .now { color: var(--soft); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .off { cursor: default; color: var(--soft); }
  .none { margin: 0; padding: 14px 16px; color: var(--soft); }
  .help { display: flex; gap: 18px; margin: 0; padding: 8px 16px; border-top: 1px solid var(--line); color: var(--soft); font-size: 12px; } .help kbd { margin-right: 4px; }
  @media (pointer: coarse) { .help { display: none; } }
  @media (max-width: 1100px) { .bar kbd { display: none; } }
  /* Too little room for the words, so only the icon stays. */
  @media (max-width: 960px) { .holder { flex: none; margin: 0; } .bar { width: 38px; height: 34px; padding: 0; justify-content: center; border-color: transparent; background: none; } .bar span { display: none; } .done.on { position: fixed; inset: 0 0 auto; height: 41px; border-width: 0 0 1px; border-radius: 0; padding: 0 8px 0 16px; z-index: 3; } }
</style>
