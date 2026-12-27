<script lang="ts">
  import { tick } from 'svelte';
  import Check from '@lucide/svelte/icons/check';
  import type { Drawn } from '../engine/pdf-read';

  export interface Thumb { id: number; key: string; label: string; draw: (canvas: HTMLCanvasElement, width: number, height: number) => Drawn }
  interface Props {
    items: Thumb[]; selected: Set<number>; onselect: (ids: Set<number>) => void;
    /** Puts pages before the one now at `to`. */
    onmove: (ids: Set<number>, to: number) => void;
    onstep: (ids: Set<number>, step: -1 | 1) => void;
    onturn: (ids: Set<number>) => void; ondelete: (ids: Set<number>) => void; onopen?: (at: number) => void;
  }
  let { items, selected, onselect, onmove, onstep, onturn, ondelete, onopen }: Props = $props();
  const cell = { w: 156, h: 206 };
  let grid: HTMLDivElement;
  let width = $state(0), height = $state(0), top = $state(0), focus = $state(0), anchor = 0, dragged = $state<Set<number> | null>(null), over = $state(-1);
  const columns = $derived(Math.max(2, Math.floor(width / cell.w))), rows = $derived(Math.ceil(items.length / columns));
  // Only the pages in view, and one row on each side, are drawn. Large files stay quick.
  const first = $derived(Math.max(0, Math.floor(top / cell.h) - 1)), last = $derived(Math.min(rows, Math.ceil((top + height) / cell.h) + 1));
  const shown = $derived(items.slice(first * columns, last * columns).map((item, i) => ({ item, at: first * columns + i })));
  const at = $derived(Math.min(focus, items.length - 1));
  /** The one page Tab stops on: the last one used, or the first on screen when that one is scrolled away. */
  const stop = $derived(shown.some((s) => s.at === at) ? at : shown[0]?.at);
  const paint = (item: Thumb) => (canvas: HTMLCanvasElement) => {
    const drawn = item.draw(canvas, cell.w - 28, cell.h - 52);
    drawn.done.catch(() => {});
    return () => drawn.stop();
  };
  const range = (from: number, to: number) => new Set(items.slice(Math.min(from, to), Math.max(from, to) + 1).map((i) => i.id));
  function toggle(id: number) { const next = new Set(selected); if (!next.delete(id)) next.add(id); return next; }
  /** The pages an action is about: the chosen ones, or the one in focus. */
  const acting = (i: number) => (selected.has(items[i].id) ? selected : new Set([items[i].id]));
  async function go(to: number) {
    focus = Math.max(0, Math.min(items.length - 1, to));
    const y = Math.floor(focus / columns) * cell.h;
    if (y < grid.scrollTop) grid.scrollTop = y; else if (y + cell.h > grid.scrollTop + height) grid.scrollTop = y + cell.h - height;
    top = grid.scrollTop;
    await tick();
    grid.querySelector<HTMLElement>(`[data-at="${focus}"]`)?.focus({ preventScroll: true });
  }
  function click(e: MouseEvent, i: number) {
    focus = i;
    // The mark in the corner adds and removes, as the modifier keys do.
    const marked = (e.target as Element).closest('.pick');
    if (e.shiftKey) return onselect(range(anchor, i));
    anchor = i;
    onselect(marked || e.ctrlKey || e.metaKey ? toggle(items[i].id) : selected.size === 1 && selected.has(items[i].id) ? new Set() : new Set([items[i].id]));
  }
  const all = () => onselect(new Set(items.map((t) => t.id)));
  /** Select all and Escape work from anywhere but a field, not only from a page. */
  function anyKeys(e: KeyboardEvent) {
    if (e.defaultPrevented || (e.target as Element).matches('input, textarea, select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); all(); }
    else if (e.key === 'Escape') onselect(new Set());
  }
  async function keys(e: KeyboardEvent, i: number) {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns } as Record<string, number>)[e.key];
    const key = e.key.toLowerCase(), command = e.ctrlKey || e.metaKey;
    if (step !== undefined || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      if (e.altKey && step !== undefined) {
        const id = items[i].id;
        onstep(acting(i), step < 0 ? -1 : 1);
        await tick();
        return go(items.findIndex((t) => t.id === id));
      }
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, i + step));
      if (e.shiftKey) onselect(range(anchor, to)); else anchor = to;
      return go(to);
    }
    if (e.key === ' ') { e.preventDefault(); anchor = i; onselect(toggle(items[i].id)); }
    else if (e.key === 'Enter') { e.preventDefault(); onopen?.(i); }
    else if (command && key === 'a') { e.preventDefault(); all(); }
    else if (e.key === 'Escape') onselect(new Set());
    else if (key === 'r' && !command) onturn(acting(i));
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); ondelete(acting(i)); await tick(); void go(i); }
  }
  function drop(e: DragEvent, i: number) {
    if (!dragged) return;
    e.preventDefault();
    // Dropped on a page further on, the pages go after it.
    const from = items.findIndex((t) => dragged!.has(t.id));
    onmove(dragged, i > from ? i + 1 : i);
    dragged = null; over = -1;
  }
</script>

<svelte:window onkeydown={anyKeys} />
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (Escape does the same by keyboard) -->
<div class="grid" bind:this={grid} bind:clientWidth={width} bind:clientHeight={height} onscroll={(e) => (top = e.currentTarget.scrollTop)}
  onclick={(e) => { if (!(e.target as Element).closest('li')) onselect(new Set()); }}>
  <ul style:height="{rows * cell.h}px" role="listbox" aria-label="Pages" aria-multiselectable="true">
    {#each shown as { item, at: i } (item.key)}
      <li role="option" aria-selected={selected.has(item.id)} aria-posinset={i + 1} aria-setsize={items.length} tabindex={stop === i ? 0 : -1} data-at={i} class={{ over: over === i }}
        style:top="{Math.floor(i / columns) * cell.h}px" style:left="{(i % columns) * (100 / columns)}%" style:width="{100 / columns}%" style:height="{cell.h}px"
        draggable="true" onclick={(e) => click(e, i)} onkeydown={(e) => keys(e, i)} ondblclick={() => onopen?.(i)}
        ondragstart={(e) => { dragged = acting(i); e.dataTransfer?.setData('text/plain', item.label); }} ondragend={() => { dragged = null; over = -1; }}
        ondragover={(e) => { if (dragged) { e.preventDefault(); over = i; } }} ondrop={(e) => drop(e, i)}>
        <span class="pick" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
        <span class="sheet"><canvas {@attach paint(item)} aria-hidden="true"></canvas></span>
        <span class="label">{item.label}</span>
      </li>
    {/each}
  </ul>
</div>

<style>
  .grid { flex: 1; min-height: 0; overflow: auto; padding: 12px; }
  ul { position: relative; margin: 0; padding: 0; list-style: none; }
  li { position: absolute; display: grid; grid-template-rows: minmax(0, 1fr) auto; justify-items: center; gap: 6px; padding: 8px; cursor: pointer; user-select: none; }
  li:hover { background: var(--hover); }
  li:focus-visible { outline-offset: -2px; }
  li[aria-selected='true'] { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .pick { position: absolute; top: 6px; left: 6px; z-index: 1; width: 22px; height: 22px; display: grid; place-items: center; border: 1.5px solid var(--edge); border-radius: 4px; background: var(--field); color: transparent; opacity: 0; }
  li:hover .pick, li:focus-visible .pick, li[aria-selected='true'] .pick { opacity: 1; }
  .pick:hover { border-color: var(--accent); color: var(--soft); }
  li[aria-selected='true'] .pick { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  li:hover canvas { outline-color: var(--accent); }
  @media (pointer: coarse) { .pick { opacity: 1; width: 28px; height: 28px; } }
  .over { box-shadow: inset 3px 0 var(--accent); }
  .sheet { display: grid; place-items: center; align-self: stretch; min-height: 0; }
  canvas { max-width: 100%; max-height: 154px; background: #fff; outline: 1px solid var(--line); }
  .label { font-variant-numeric: tabular-nums; padding: 1px 8px; border-radius: 3px; }
  li[aria-selected='true'] canvas { outline: 3px solid var(--accent); outline-offset: 1px; }
  li[aria-selected='true'] .label { background: var(--accent); color: var(--on-accent); }
</style>
