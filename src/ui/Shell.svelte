<script lang="ts" generics="T extends { id: string; name: string; group: string; words: string[] }">
  import type { Snippet } from 'svelte';
  import { tabs } from './tabs.svelte';
  import { search } from './tools';

  interface FileLine { id: string; name: string; note: string; thumb?: string }
  interface Props {
    /** What is being edited, such as "Image". */
    label: string;
    tools: T[]; tool: T['id']; used?: (id: T['id']) => boolean;
    files: FileLine[]; chosen: string | null; onselect: (id: string) => void; onclose: (id: string) => void;
    /** The button after the open files. */
    more: string; onmore: () => void; opening: number;
    work: Snippet; options: Snippet; action?: Snippet; notice?: Snippet; footer?: Snippet;
  }
  let { label, tools, tool = $bindable(), used, files, chosen, onselect, onclose, more, onmore, opening, work, options, action, notice, footer }: Props = $props();
  let query = $state(''), finder: HTMLInputElement;
  const found = $derived(search(query, tools)), current = $derived(tools.find((t) => t.id === tool)!);
  function pick(id: T['id']) { tool = id; query = ''; }
  function keys(e: KeyboardEvent) {
    if (e.key !== '/' || (e.target as HTMLElement).matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])')) return;
    e.preventDefault();
    finder.focus();
  }
</script>

<svelte:window onkeydown={keys} />
<div class="shell" id="editor" role="tabpanel" aria-labelledby="tab-{tabs.now}">
  <nav aria-label="Tools">
    <input bind:this={finder} type="search" placeholder="Find a tool" aria-label="Find a tool" bind:value={query}
      onkeydown={(e) => { if (e.key === 'Enter' && found[0]) pick(found[0].tool.id); if (e.key === 'Escape') query = ''; }}>
    <div class="tools">
      {#each found as { tool: t, word }, i (t.id)}
        {#if !query && t.group !== found[i - 1]?.tool.group}<h2>{t.group}</h2>{/if}
        <button aria-current={tool === t.id} onclick={() => pick(t.id)}>
          <span>{t.name}{#if word}<small>{word}</small>{/if}</span>
          {#if used?.(t.id)}<small>in use</small>{/if}
        </button>
      {:else}<p class="soft">No tool matches “{query}”.</p>{/each}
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

  <aside aria-label="Options">
    <header><h2>{current.name}</h2>{@render action?.()}</header>
    <div class="options">{@render options()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </aside>
</div>

<style>
  .shell { display: grid; grid-template-columns: 212px minmax(0, 1fr) 288px; min-height: 0; }
  nav, aside { background: var(--panel); display: flex; flex-direction: column; min-height: 0; }
  nav { border-right: 1px solid var(--line); } aside { border-left: 1px solid var(--line); }
  nav input { margin: 12px 14px 4px; }
  .tools { overflow: auto; padding-bottom: 12px; }
  .tools h2 { font-size: 12px; font-weight: 400; color: var(--soft); margin: 14px 14px 4px; }
  .tools button { display: flex; justify-content: space-between; align-items: baseline; width: 100%; text-align: left; border: 0; background: none; padding: 6px 14px; border-left: 3px solid transparent; }
  .tools button:hover { background: var(--hover); }
  .tools button[aria-current='true'] { border-left-color: var(--accent); background: var(--hover); font-weight: 600; }
  .tools small { color: var(--soft); font-weight: 400; } .tools span small { display: block; } .tools p { margin: 8px 14px; }
  .work { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .work :global(.message) { margin: 0; padding: 8px 12px; background: var(--panel); border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 12px; align-items: center; }
  .work :global(.empty) { margin: auto; padding: 24px; width: min(100%, 440px); }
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
  footer :global(.row) { display: grid; grid-template-columns: auto auto 1fr; gap: 6px; }
  footer :global(.row.stop) { grid-template-columns: 1fr auto; align-items: center; } footer :global(progress) { width: 100%; height: 6px; accent-color: var(--accent); }
  @media (max-width: 800px) {
    .shell { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(180px, 1fr) minmax(0, 44dvh); }
    nav { border: 0; border-bottom: 1px solid var(--line); } .tools h2 { display: none; } nav input { margin: 8px 12px 0; }
    .tools { display: flex; overflow-x: auto; padding: 0; scrollbar-width: none; } .tools button { flex: none; width: auto; white-space: nowrap; border: 0; border-bottom: 3px solid transparent; padding: 10px 12px; gap: 6px; } .tools button[aria-current='true'] { border-bottom-color: var(--accent); }
    aside { border: 0; border-top: 1px solid var(--line); } .show span { width: 110px; }
    aside header { min-height: 40px; } .options { padding: 12px 16px; } .options :global(.apply) { display: flex; padding: 8px 0 12px; margin-bottom: -12px; bottom: -12px; } .options :global(.apply button) { flex: 1; } footer { padding: 8px 16px 12px; gap: 6px; grid-template-columns: minmax(0, 1fr); } footer :global(.all) { padding: 4px; } footer :global(.result b) { font-size: 17px; } footer :global(.result br) { display: none; }
  }
</style>
