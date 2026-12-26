<script lang="ts">
  import { fileSize } from '../lib/files';
  import { changeCase, changeLines, countText, countWords, findAll, lineRange, replaceAll, type CaseChange, type Eol, type LineChange } from '../lib/text';
  import Shell from './Shell.svelte';
  import { texts, type TextFile, type TextTool } from './texts.svelte';

  let { choose }: { choose: () => void } = $props();
  const tools: { id: TextTool; name: string; group: string; words: string[] }[] = [
    { id: 'file', name: 'Name and format', group: 'File', words: ['rename', 'save as', 'line endings', 'extension'] },
    { id: 'details', name: 'Details', group: 'File', words: ['word count', 'character count', 'lines', 'reading time'] },
    { id: 'find', name: 'Find and replace', group: 'Edit', words: ['search', 'substitute'] },
    { id: 'case', name: 'Change case', group: 'Edit', words: ['uppercase', 'lowercase', 'capitalize', 'title case', 'sentence case'] },
    { id: 'lines', name: 'Clean up lines', group: 'Edit', words: ['sort', 'remove duplicates', 'remove empty lines', 'trim spaces', 'reverse'] },
  ];
  let area = $state<HTMLTextAreaElement>(), query = $state(''), to = $state(''), matchCase = $state(false), words = $state(false), size = $state(15), wrap = $state(true), note = $state('');
  const file = $derived(texts.chosen), text = $derived(file?.text ?? ''), chosen = $derived(!!file && file.selection.to > file.selection.from);
  const found = $derived(texts.tool === 'find' ? findAll(text, query, { matchCase, words }) : []);
  const at = $derived(found.findIndex(([from, end]) => from === file?.selection.from && end === file.selection.to));
  const counts = $derived(texts.tool === 'details' ? countText(text) : null), total = $derived(countWords(text));
  const find = (id: string) => texts.items.find((i) => i.id === id)!;

  // A tool or undo moved the selection, so the text box follows. Typing doesn't come through here.
  $effect(() => {
    if (!file || !area || !file.moved) return;
    const { from, to } = file.selection;
    if (area.selectionStart === from && area.selectionEnd === to) return;
    const back = document.activeElement as HTMLElement | null;
    area.setSelectionRange(from, to);
    // Browsers scroll to the selection when the box gets focus.
    area.blur();
    area.focus();
    if (back && back !== area && back !== document.body) back.focus({ preventScroll: true });
  });
  function next(step: 1 | -1) {
    if (!file || !found.length) return;
    const { from, to } = file.selection;
    const i = at >= 0 ? at + step : step > 0 ? found.findIndex((f) => f[0] >= to) : found.findLastIndex((f) => f[1] <= from);
    file.select(...found[(i < 0 && step > 0 ? 0 : i + found.length) % found.length]);
  }
  function replaceOne() {
    if (!file) return;
    if (at < 0) return next(1);
    const [from, end] = found[at];
    file.replace(text.slice(0, from) + to + text.slice(end), from + to.length, from + to.length);
    const [after] = findAll(file.text, query, { matchCase, words }).filter((f) => f[0] >= from + to.length);
    if (after) file.select(...after);
  }
  function replaceEvery() {
    if (!file) return;
    const n = found.length;
    file.replace(replaceAll(text, query, to, { matchCase, words }), 0, 0);
    note = `Replaced ${n}.`;
  }
  /** Runs a tool on the selection, or on everything when nothing is selected. */
  function change(run: (t: string) => string, whole = false) {
    if (!file) return;
    const { from, to } = file.selection, [a, b] = !chosen ? [0, text.length] : whole ? lineRange(text, from, to) : [from, to], made = run(text.slice(a, b));
    file.replace(text.slice(0, a) + made + text.slice(b), a, chosen ? a + made.length : a);
  }
  const cases: [CaseChange, string][] = [['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'], ['sentence', 'Sentence case']];
  const lines: [LineChange, string][] = [['sort', 'Sort A to Z'], ['sortDown', 'Sort Z to A'], ['reverse', 'Reverse the order'], ['unique', 'Remove repeated lines'], ['empty', 'Remove empty lines'], ['trim', 'Remove spaces at both ends']];
  function close(f: TextFile) { if (!f.changed || !f.text || confirm(`Close ${f.name} without saving?`)) texts.remove(f); }
</script>

<Shell label="Text" {tools} bind:tool={texts.tool} files={texts.items.map((i) => ({ id: i.id, name: i.name || 'untitled.txt', note: `${fileSize(i.size)}${i.changed ? ', edited' : ''}` }))} chosen={file?.id ?? null}
  onselect={(id) => (texts.chosen = find(id))} onclose={(id) => close(find(id))} more="Add texts" onmore={choose} opening={0} footer={file ? footer : undefined}>
  {#snippet action()}{#if file}<button onclick={() => texts.create()}>New text</button>{/if}{/snippet}
  {#snippet work()}
    {#if file}
      {#key file.id}
        <textarea class="page" bind:this={area} value={text} wrap={wrap ? 'soft' : 'off'} spellcheck="false" aria-label="Text of {file.name}" style:font-size="{size}px"
          onbeforeinput={(e) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); if (e.inputType === 'historyUndo') file.undo(); else file.redo(); } }}
          oninput={(e) => file.type(e.currentTarget.value, (e as unknown as InputEvent).inputType, e.currentTarget.selectionStart, e.currentTarget.selectionEnd)}
          onselect={(e) => { file.selection = { from: e.currentTarget.selectionStart, to: e.currentTarget.selectionEnd }; }}
          onkeyup={(e) => { file.selection = { from: e.currentTarget.selectionStart, to: e.currentTarget.selectionEnd }; }}
          onpointerup={(e) => { const t = e.currentTarget; setTimeout(() => { file.selection = { from: t.selectionStart, to: t.selectionEnd }; }); }}></textarea>
      {/key}
      <div class="bar">
        <span class="soft">{total.toLocaleString()} {total === 1 ? 'word' : 'words'}</span>
        <label class="check"><input type="checkbox" bind:checked={wrap}> Wrap lines</label>
        <span class="zoom"><button onclick={() => (size = Math.max(10, size - 1))} aria-label="Smaller text">−</button><span class="size">{size} px</span><button onclick={() => (size = Math.min(40, size + 1))} aria-label="Larger text">+</button></span>
      </div>
    {:else}
      <div class="empty">
        <h2>Write or open a text</h2>
        <p>Start a new one, drop files anywhere, or choose them.</p>
        <p class="start"><button class="main" onclick={() => texts.create()}>New text</button> <button onclick={choose}>Choose files</button></p>
        <p class="soft">Plain text such as TXT, Markdown, CSV, JSON or subtitles. Everything happens in this browser. Your files are never uploaded.</p>
      </div>
    {/if}
  {/snippet}
  {#snippet options()}
    {#if !file}<p class="soft">Options appear here once a text is open.</p>
    {:else if texts.tool === 'find'}
      <label class="field">Find<input type="text" bind:value={query} oninput={() => (note = '')} onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(e.shiftKey ? -1 : 1); } }}></label>
      <label class="field">Replace with<input type="text" bind:value={to}></label>
      <label class="check"><input type="checkbox" bind:checked={matchCase}> Match capital letters</label>
      <label class="check"><input type="checkbox" bind:checked={words}> Whole words only</label>
      <p class="soft" role="status">{note || (query ? (at >= 0 ? `${at + 1} of ${found.length}` : `${found.length} found`) : 'Type something to find.')}</p>
      <div class="pair">
        <button onclick={() => next(-1)} disabled={!found.length}>Previous</button><button onclick={() => next(1)} disabled={!found.length}>Next</button>
        <button onclick={replaceOne} disabled={!found.length}>Replace</button><button onclick={replaceEvery} disabled={!found.length}>Replace all</button>
      </div>
    {:else if texts.tool === 'case'}
      <p class="soft">{chosen ? 'Changes the selected text.' : 'Changes everything. Select some text to change only that.'}</p>
      {#each cases as [id, name]}<button onclick={() => change((t) => changeCase(t, id))}>{name}</button>{/each}
    {:else if texts.tool === 'lines'}
      <p class="soft">{chosen ? 'Changes the selected lines.' : 'Changes every line. Select some lines to change only those.'}</p>
      {#each lines as [id, name]}<button onclick={() => change((t) => changeLines(t, id), true)}>{name}</button>{/each}
    {:else if counts}
      <dl>
        <dt>Words</dt><dd>{counts.words.toLocaleString()}</dd>
        <dt>Characters</dt><dd>{counts.characters.toLocaleString()}</dd>
        <dt>Without spaces</dt><dd>{counts.withoutSpaces.toLocaleString()}</dd>
        <dt>Lines</dt><dd>{counts.lines.toLocaleString()}</dd>
        <dt>Paragraphs</dt><dd>{counts.paragraphs.toLocaleString()}</dd>
        <dt>Reading time</dt><dd>{counts.words < 240 ? 'Under a minute' : `About ${Math.round(counts.words / 240)} min`}</dd>
      </dl>
    {:else}
      <label class="field">File name<input type="text" bind:value={file.name} spellcheck="false"></label>
      <p class="soft">End it with .txt, .md, .csv or whatever suits the text.</p>
      <label class="field">Line endings<select value={file.eol} onchange={(e) => (file.eol = e.currentTarget.value as Eol)}><option value={'\n'}>Mac, Linux and web (LF)</option><option value={'\r\n'}>Windows (CRLF)</option></select></label>
      <p class="soft">Saved as UTF-8, which every current app reads.</p>
    {/if}
  {/snippet}
</Shell>
{#snippet footer()}
  {#if file}
    <p class="result"><b>{fileSize(file.size)}</b> {file.changed ? 'not saved ' : ''}<br><span class="soft">{file.name}</span></p>
    <div class="row">
      <button onclick={() => file.undo()} disabled={!file.canUndo}>Undo</button>
      <button onclick={() => file.redo()} disabled={!file.canRedo}>Redo</button>
      <button class="main" onclick={() => file.save()} disabled={!file.changed}>Save</button>
    </div>
    {#if !file.changed}<p class="soft">Nothing to save yet.</p>{/if}
  {/if}
{/snippet}

<style>
  .page { flex: 1; min-height: 0; resize: none; border: 0; border-radius: 0; background: var(--field); padding: 24px max(24px, calc(50% - 380px)); line-height: 1.6; font-family: ui-monospace, Menlo, Consolas, monospace; tab-size: 4; }
  .page:focus-visible { outline: none; }
  .bar { display: flex; align-items: center; gap: 20px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; }
  .zoom { margin-left: auto; display: flex; align-items: center; } .zoom button { border-color: transparent; background: none; padding: 4px 10px; } .size { min-width: 3em; text-align: center; font-variant-numeric: tabular-nums; }
  .start { display: flex; gap: 8px; }
  input[type='text'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
</style>
