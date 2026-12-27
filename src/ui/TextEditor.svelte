<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { colorLines, languageOf } from '../lib/highlight';
  import { texts, type TextFile } from './texts.svelte';

  let { file, size, wrap, hidden }: { file: TextFile; size: number; wrap: boolean; hidden: boolean } = $props();
  let area = $state<HTMLTextAreaElement>();
  let left = $state(0), top = $state(0), width = $state(0), height = $state(0), bar = $state(0);
  const height1 = $derived(Math.round(size * 1.6)), text = $derived(file.text);
  /** Past these sizes, drawing a second copy of the text would make typing slow. */
  const few = $derived(text.length <= 200_000);
  const count = $derived.by(() => { let n = 1; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++; return n; });
  // Wrapped lines have no set height, so all of them must be drawn to know where each one is.
  const long = $derived(wrap && (!few || count > 5000));
  const numbers = $derived(texts.numbers && !long), language = $derived(texts.colors && few && !long ? languageOf(file.name) : null);
  const layer = $derived(numbers || !!language);
  const lines = $derived(layer && few ? colorLines(text, language) : null);
  const first = $derived(wrap ? 0 : Math.max(0, Math.floor(top / height1) - 5));
  const shown = $derived(wrap ? count : Math.max(0, Math.min(count - first, Math.ceil(height / height1) + 15)));
  const places = $derived(layer ? Array.from({ length: shown }, (_, i) => first + i) : []);
  const gutter = $derived(numbers ? `${String(count).length + 2}ch` : '0px');

  const marks = $derived(texts.marks?.file === file && texts.marks.list.length ? texts.marks : null);
  /** The text cut at the matches nearest the selected one, so that thousands of them stay quick. */
  const pieces = $derived.by(() => {
    if (!marks) return null;
    const first = Math.max(0, marks.at - 500), out: [string, 'on' | 'found' | null][] = [];
    let from = 0;
    for (let i = first; i < Math.min(marks.list.length, first + 1000); i++) {
      const [a, b] = marks.list[i];
      out.push([text.slice(from, a), null], [text.slice(a, b), i === marks.at ? 'on' : 'found']);
      from = b;
    }
    out.push([text.slice(from), null]);
    return out;
  });
  let marked = $state<HTMLDivElement>();
  /** A new search shows its first match, if none is in sight. */
  const sought = $derived(marks?.query);
  $effect(() => {
    if (!sought || !area) return;
    void tick().then(() => {
      const all = [...marked?.querySelectorAll('mark') ?? []];
      if (!area || !all.length || all.some((m) => m.offsetTop >= area!.scrollTop && m.offsetTop + m.offsetHeight <= area!.scrollTop + area!.clientHeight)) return;
      area.scrollTop = all[0].offsetTop - area.clientHeight / 3;
      measure();
    });
  });

  function measure() {
    if (!area) return;
    ({ scrollLeft: left, scrollTop: top, clientWidth: width, clientHeight: height } = area);
    bar = area.offsetWidth - area.clientWidth;
  }
  $effect(() => {
    if (!area) return;
    const watch = new ResizeObserver(measure);
    watch.observe(area);
    return () => watch.disconnect();
  });
  // A new text or layout can bring or remove the scroll bar.
  $effect(() => { void text; void wrap; void size; void width; void numbers; measure(); });

  /** Scrolls so that a place in the text shows, measured with a hidden copy of the box. */
  function reveal(box: HTMLTextAreaElement, at: number) {
    const copy = box.cloneNode() as HTMLTextAreaElement;
    copy.removeAttribute('aria-label');
    copy.setAttribute('aria-hidden', 'true');
    copy.tabIndex = -1;
    Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', height: '0', width: `${box.offsetWidth}px`, overflowY: box.offsetWidth > box.clientWidth ? 'scroll' : 'hidden', overflowX: 'hidden' });
    copy.value = box.value.slice(0, at);
    box.parentElement!.append(copy);
    const y = copy.scrollHeight - parseFloat(getComputedStyle(copy).paddingBottom) - height1;
    copy.remove();
    if (y < box.scrollTop || y + height1 > box.scrollTop + box.clientHeight) box.scrollTop = y - box.clientHeight / 3;
    if (at === box.value.lastIndexOf('\n', at - 1) + 1) box.scrollLeft = 0;
    measure();
  }

  // A tool or undo moved the selection, so the text box follows. Typing doesn't come through here.
  $effect(() => {
    if (!file.moved || !area) return;
    const { from, to } = untrack(() => file.selection);
    if (area.selectionStart === from && area.selectionEnd === to) return;
    const back = document.activeElement as HTMLElement | null;
    area.setSelectionRange(from, to);
    // Browsers may scroll to the selection sideways when the box gets focus.
    area.blur();
    area.focus();
    if (back && back !== area && back !== document.body) back.focus({ preventScroll: true });
    untrack(() => reveal(area!, from));
  });
  const select = (t: HTMLTextAreaElement) => { file.selection = { from: t.selectionStart, to: t.selectionEnd }; };
</script>

<div class={['editor', { hidden, wrap, colored: !!language }]} style:font-size="{size}px" style:line-height="{height1}px" style:--gutter={gutter}>
  {#if pieces}
    <div class="under marks" aria-hidden="true" style:right="{bar}px">
      <div class="text" bind:this={marked} style:transform="translate({-left}px, {-top}px)">{#each pieces as [part, kind]}{#if kind}<mark class={kind}>{part}</mark>{:else}{part}{/if}{/each}</div>
    </div>
  {/if}
  {#if layer}
    <div class="under" aria-hidden="true" style:right="{bar}px">
      <div class="text" style:transform="translate({-left}px, {first * height1 - top}px)">
        {#each places as i (i)}
          <!-- colorLines escapes all of the text. -->
          <div class="line">{#if numbers && wrap}<span class="number" data-n={i + 1}></span>{/if}{@html lines?.[i] ?? ''}</div>
        {/each}
      </div>
    </div>
  {/if}
  <textarea class="page" bind:this={area} value={text} wrap={wrap ? 'soft' : 'off'} spellcheck="false" aria-label="Text of {file.name}" onscroll={measure}
    onbeforeinput={(e) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); if (e.inputType === 'historyUndo') file.undo(); else file.redo(); } }}
    oninput={(e) => file.type(e.currentTarget.value, (e as unknown as InputEvent).inputType, e.currentTarget.selectionStart, e.currentTarget.selectionEnd)}
    onselect={(e) => select(e.currentTarget)} onkeyup={(e) => select(e.currentTarget)}
    onpointerup={(e) => { const t = e.currentTarget; setTimeout(() => select(t)); }}></textarea>
  <!-- Lines that don't wrap scroll sideways, so their numbers go on top. -->
  {#if numbers && !wrap}
    <div class="gutter" aria-hidden="true" style:height="{height}px">
      <div style:transform="translateY({first * height1 - top}px)">{#each places as i (i)}<div class="line"><span class="number" data-n={i + 1}></span></div>{/each}</div>
    </div>
  {/if}
</div>
{#if (texts.numbers || texts.colors) && long}<p class="note soft">Turn off Wrap lines to see line numbers on a text this long.</p>
{:else if texts.colors && !few}<p class="note soft">This text is too long to color.</p>{/if}

<style>
  .editor { position: relative; min-height: 0; min-width: 0; overflow: hidden; background: var(--field); font-family: ui-monospace, Menlo, Consolas, monospace; tab-size: 4; --margin: var(--side, max(24px, calc(50% - 380px))); --left: max(var(--margin), calc(var(--gutter) + 8px)); }
  .hidden { display: none; }
  textarea, .text { padding: 24px var(--margin) 24px var(--left); font: inherit; letter-spacing: normal; }
  textarea { position: relative; display: block; width: 100%; height: 100%; resize: none; border: 0; border-radius: 0; background: transparent; }
  textarea:focus-visible { outline: none; }
  .under { position: absolute; top: 0; bottom: 0; left: 0; overflow: hidden; pointer-events: none; }
  .text { color: transparent; white-space: pre; }
  .wrap .text { white-space: pre-wrap; overflow-wrap: break-word; }
  .marks .text { position: relative; }
  .colored .marks .text { color: transparent; }
  mark { color: transparent; background: light-dark(#fde08a, #6d5a14); }
  mark.on { background: light-dark(#f7a440, #a85d0a); outline: 1px solid var(--text); }
  .line { position: relative; min-height: 1lh; }
  .line > .number { position: absolute; top: 0; right: calc(100% + 1ch); color: var(--soft); white-space: nowrap; }
  .number::before { content: attr(data-n); }
  .gutter { position: absolute; top: 24px; left: 0; width: var(--left); overflow: hidden; pointer-events: none; background: var(--field); }
  .gutter .line > .number { right: 1ch; }
  .colored textarea { color: transparent; caret-color: var(--text); }
  .colored textarea::selection { color: transparent; background: color-mix(in srgb, var(--accent) 30%, transparent); }
  .colored .text { color: var(--text); }
  .colored :global(.note) { color: var(--soft); }
  .colored :global(.string) { color: light-dark(#0b6b3a, #8fd3a5); }
  .colored :global(.number) { color: light-dark(#8a4500, #f0b673); }
  .colored .line > .number { color: var(--soft); }
  .colored :global(.key) { color: light-dark(#8a2a62, #ee9fcb); }
  .colored :global(.name) { color: light-dark(#0b50b0, #8fbcff); }
  @media (max-width: 800px) { .editor { --margin: 16px; } textarea, .text { padding-block: 16px; } .gutter { top: 16px; } }
  p.note { margin: 0; padding: 6px 12px; border-top: 1px solid var(--line); background: var(--panel); }
</style>
