<script lang="ts">
  import { fileSize } from '../lib/files';
  import { addAffixes, changeCase, changeLines, countText, countWords, joinLines, numberLines, removeAccents, type CaseChange, type Eol, type LineChange } from '../lib/text';
  import { placeholder } from '../lib/encode';
  import CsvTable from './CsvTable.svelte';
  import DiffView from './DiffView.svelte';
  import MarkdownView from './MarkdownView.svelte';
  import TextCompare from './TextCompare.svelte';
  import TextDraft from './TextDraft.svelte';
  import TextEditor from './TextEditor.svelte';
  import TextView from './TextView.svelte';
  import TextMarkdown from './TextMarkdown.svelte';
  import Shell from './Shell.svelte';
  import TextCheck from './TextCheck.svelte';
  import TextEncode from './TextEncode.svelte';
  import TextFind from './TextFind.svelte';
  import { texts, type TextFile, type TextTool } from './texts.svelte';

  let { choose }: { choose: () => void } = $props();
  const tools: { id: TextTool; name: string; group: string; words: string[] }[] = [
    { id: 'file', name: 'Name and format', group: 'File', words: ['rename', 'save as', 'line endings', 'extension'] },
    { id: 'draft', name: 'Keep a draft', group: 'File', words: ['autosave', 'auto save', 'restore', 'recover', 'unsaved'] },
    { id: 'details', name: 'Details', group: 'File', words: ['word count', 'character count', 'lines', 'reading time'] },
    { id: 'find', name: 'Find and replace', group: 'Edit', words: ['search', 'substitute', 'regular expression', 'regex', 'pattern'] },
    { id: 'case', name: 'Change case', group: 'Edit', words: ['uppercase', 'lowercase', 'capitalize', 'title case', 'sentence case'] },
    { id: 'lines', name: 'Clean up lines', group: 'Edit', words: ['sort', 'remove duplicates', 'remove empty lines', 'trim spaces', 'reverse', 'number lines', 'join lines', 'merge lines', 'add prefix', 'add suffix', 'before and after each line', 'remove accents', 'diacritics'] },
    { id: 'encode', name: 'Encode and hash', group: 'Edit', words: ['Base64', 'decode', 'URL encode', 'percent encoding', 'HTML entities', 'escape', 'unescape', 'SHA-256', 'SHA-1', 'SHA-512', 'checksum'] },
    { id: 'filler', name: 'Placeholder text', group: 'Edit', words: ['lorem ipsum', 'dummy text', 'filler', 'sample text'] },
    { id: 'format', name: 'Check and format', group: 'Check', words: ['JSON', 'XML', 'CSV', 'TSV', 'validate', 'format', 'pretty print', 'beautify', 'minify', 'table', 'spreadsheet', 'separator', 'delimiter'] },
    { id: 'compare', name: 'Compare', group: 'Check', words: ['diff', 'difference', 'changes', 'two files', 'side by side'] },
    { id: 'markdown', name: 'Markdown preview', group: 'Check', words: ['md', 'render', 'export HTML', 'save as HTML', 'Markdown to HTML', 'README'] },
    { id: 'view', name: 'Lines and colors', group: 'View', words: ['line numbers', 'go to line', 'jump to line', 'syntax highlighting', 'colors'] },
  ];
  let area = $state<HTMLTextAreaElement>(), size = $state(15), wrap = $state(true);
  let paragraphs = $state(3), before = $state(''), after = $state(''), between = $state(' ');
  const file = $derived(texts.chosen), text = $derived(file?.text ?? ''), chosen = $derived(!!file?.hasSelection);
  const counts = $derived(texts.tool === 'details' ? countText(text) : null), total = $derived(countWords(text));
  const find = (id: string) => texts.items.find((i) => i.id === id)!;

  const cases: [CaseChange, string][] = [['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'], ['sentence', 'Sentence case']];
  const lines: [LineChange, string][] = [['sort', 'Sort A to Z'], ['sortDown', 'Sort Z to A'], ['reverse', 'Reverse the order'], ['unique', 'Remove repeated lines'], ['empty', 'Remove empty lines'], ['trim', 'Remove spaces at both ends']];
  const count = $derived(Math.max(1, Math.min(100, Math.round(paragraphs) || 1)));
  /** What the open text is compared with: another open text, or a pasted one. */
  function against(f: TextFile) {
    const other = texts.items.find((t) => t.id === f.against && t !== f);
    return other ? { text: other.text, name: other.name } : f.pasted ? { text: f.pasted, name: 'the pasted text' } : null;
  }
  function close(f: TextFile) { if (!f.changed || !f.text || confirm(`Close ${f.name} without saving?`)) texts.remove(f); }
</script>

<Shell label="Text" {tools} bind:tool={texts.tool} files={texts.items.map((i) => ({ id: i.id, name: i.name || 'untitled.txt', note: `${fileSize(i.size)}${i.changed ? ', edited' : ''}` }))} chosen={file?.id ?? null}
  onselect={(id) => (texts.chosen = find(id))} onclose={(id) => close(find(id))} more="Add texts" onmore={choose} opening={0} footer={file ? footer : undefined}>
  {#snippet action()}{#if file}<button onclick={() => texts.create()}>New text</button>{/if}{/snippet}
  {#snippet work()}
    {#if file}
      {const other = $derived(texts.tool === 'compare' ? against(file) : null)}
      {#if other}
        {#key file.id}<div class="views"><DiffView first={text} second={other.text} names={[file.name, other.name]} ignoreSpaces={texts.ignoreSpaces} /></div>{/key}
      {:else if texts.tool === 'format' && file.table}
        {#key file.id}<CsvTable {text} name={file.name} />{/key}
      {:else}
      <div class={['views', { both: texts.tool === 'markdown' && texts.view === 'both' }]}>
      {#key file.id}
        <TextEditor {file} {size} {wrap} hidden={texts.tool === 'markdown' && texts.view === 'preview'} />
      {/key}
      {#if texts.tool === 'markdown' && texts.view !== 'text'}{#key file.id}<MarkdownView {text} />{/key}{/if}
      </div>
      <div class="bar">
        <span class="soft">{total.toLocaleString()} {total === 1 ? 'word' : 'words'}</span>
        <label class="check"><input type="checkbox" bind:checked={wrap}> Wrap lines</label>
        <span class="zoom"><button onclick={() => (size = Math.max(10, size - 1))} aria-label="Smaller text">−</button><span class="size">{size} px</span><button onclick={() => (size = Math.min(40, size + 1))} aria-label="Larger text">+</button></span>
      </div>
      {/if}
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
      {#key file.id}<TextFind {file} />{/key}
    {:else if texts.tool === 'case'}
      <p class="soft">{chosen ? 'Changes the selected text.' : 'Changes everything. Select some text to change only that.'}</p>
      {#each cases as [id, name]}<button onclick={() => file.change((t) => changeCase(t, id))}>{name}</button>{/each}
    {:else if texts.tool === 'lines'}
      <p class="soft">{chosen ? 'Changes the selected lines.' : 'Changes every line. Select some lines to change only those.'}</p>
      {#each lines as [id, name]}<button onclick={() => file.change((t) => changeLines(t, id), true)}>{name}</button>{/each}
      <button onclick={() => file.change(numberLines, true)}>Number the lines</button>
      <button onclick={() => file.change(removeAccents)}>Remove accents</button>
      <fieldset class="group">
        <legend>Add text to every line</legend>
        <label class="field">Before each line<input type="text" bind:value={before} spellcheck="false"></label>
        <label class="field">After each line<input type="text" bind:value={after} spellcheck="false"></label>
        <button onclick={() => file.change((t) => addAffixes(t, before, after), true)} disabled={!before && !after}>Add to each line</button>
      </fieldset>
      <fieldset class="group">
        <legend>Join into one line</legend>
        <label class="field">Put between joined lines<input type="text" bind:value={between} spellcheck="false"></label>
        <button onclick={() => file.change((t) => joinLines(t, between), true)}>Join the lines</button>
      </fieldset>
    {:else if texts.tool === 'view'}
      {#key file.id}<TextView {file} />{/key}
    {:else if texts.tool === 'draft'}
      <TextDraft />
    {:else if texts.tool === 'format'}
      {#key file.id}<TextCheck {file} />{/key}
    {:else if texts.tool === 'compare'}
      {#key file.id}<TextCompare {file} />{/key}
    {:else if texts.tool === 'markdown'}
      {#key file.id}<TextMarkdown {file} />{/key}
    {:else if texts.tool === 'encode'}
      {#key file.id}<TextEncode {file} />{/key}
    {:else if texts.tool === 'filler'}
      <label class="field">Paragraphs<input type="number" min="1" max="100" bind:value={paragraphs}></label>
      <p class="soft">Made-up Latin, put where the cursor is{chosen ? ', in place of the selected text' : ''}.</p>
      <button onclick={() => file.insert(placeholder(count))}>Insert</button>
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
  .views { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
  .views.both { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .views.both { --side: 24px; }
  .views.both :global(.editor) { border-right: 1px solid var(--line); }
  @media (max-width: 800px) { .views.both { grid-template: repeat(2, minmax(0, 1fr)) / minmax(0, 1fr); } .views.both :global(.editor) { border-right: 0; border-bottom: 1px solid var(--line); } }
  .bar { display: flex; align-items: center; gap: 20px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; }
  .zoom { margin-left: auto; display: flex; align-items: center; } .zoom button { border-color: transparent; background: none; padding: 4px 10px; } .size { min-width: 3em; text-align: center; font-variant-numeric: tabular-nums; }
  .start { display: flex; gap: 8px; }
  :global(.options input[type='text']) { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
</style>
