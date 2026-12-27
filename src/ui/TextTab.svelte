<script lang="ts" module>
  /** Typed into the tools, and kept while moving between them and between tabs. */
  const typed = $state({ paragraphs: 3, before: '', after: '', between: ' ' });
</script>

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
  import { textTools } from './catalog';
  import Bar from './Bar.svelte';
  import Start from './Start.svelte';
  import Shell from './Shell.svelte';
  import TextCheck from './TextCheck.svelte';
  import TextEncode from './TextEncode.svelte';
  import TextFind from './TextFind.svelte';
  import { texts, type TextFile, type TextTool } from './texts.svelte';

  const jobs = [{ name: 'Compare two texts', tool: 'compare' }, { name: 'Check and format JSON', tool: 'format' }, { name: 'See a CSV as a table', tool: 'format' }, { name: 'Preview Markdown', tool: 'markdown' }, { name: 'Clean up lines', tool: 'lines' }, { name: 'Encode or decode Base64', tool: 'encode' }];
  let { choose }: { choose: () => void } = $props();
  let area = $state<HTMLTextAreaElement>(), size = $state(15), wrap = $state(true);
  /** Something was set with nothing open, so a new text is offered to use it on. */
  let started = $state(false);
  const file = $derived(texts.chosen), text = $derived(file?.text ?? ''), on = $derived(texts.subject), chosen = $derived(on.hasSelection);
  const counts = $derived(texts.tool === 'details' ? countText(text) : null), total = $derived(countWords(text));
  const find = (id: string) => texts.items.find((i) => i.id === id)!;

  const cases: [CaseChange, string][] = [['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'], ['sentence', 'Sentence case']];
  const lines: [LineChange, string][] = [['sort', 'Sort A to Z'], ['sortDown', 'Sort Z to A'], ['reverse', 'Reverse the order'], ['unique', 'Remove repeated lines'], ['empty', 'Remove empty lines'], ['trim', 'Remove spaces at both ends']];
  const count = $derived(Math.max(1, Math.min(100, Math.round(typed.paragraphs) || 1)));
  /** What the open text is compared with: another open text, or a pasted one. */
  function against(f: TextFile) {
    const other = texts.items.find((t) => t.id === f.against && t !== f);
    return other ? { text: other.text, name: other.name } : f.pasted ? { text: f.pasted, name: 'the pasted text' } : null;
  }
  /** The last tool that changed nothing, and on which text, to say so. */
  let said = $state.raw<{ of: string; tool: TextTool } | null>(null);
  function run(change: (t: string) => string, whole = false) {
    const before = on.text;
    on.change(change, whole);
    said = on.text === before ? { of: before, tool: texts.tool } : null;
  }
  function close(f: TextFile) { if (!f.changed || !f.text || confirm(`Close ${f.name || 'untitled.txt'} without saving?`)) texts.remove(f); }
</script>

<svelte:window oninput={(e) => { if (!file && (e.target as Element).closest('#options')) started = true; }} />

<Shell waiting={file || texts.tool === 'draft' ? undefined : 'Open a text'} label="Text" tools={textTools} bind:tool={texts.tool} files={texts.items.map((i) => ({ id: i.id, name: i.name || 'untitled.txt', note: `${fileSize(i.size)}${i.changed ? ', edited' : ''}` }))} chosen={file?.id ?? null}
  onselect={(id) => (texts.chosen = find(id))} onclose={(id) => close(find(id))} more="Add texts" onmore={choose} bar={file ? bar : undefined}>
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
      <Start title="Write or open a text" lead="Start a new one, drop files anywhere, or choose them." kinds="Plain text such as TXT, Markdown, CSV, JSON or subtitles." {choose} {jobs}>
        <button class="main" onclick={() => texts.create()}>New text</button>
        <button onclick={choose}>Choose files</button>
      </Start>
    {/if}
  {/snippet}
  {#snippet options()}
    {#if said?.of === text && said.tool === texts.tool}<p role="status">Nothing to change.</p>{/if}
    {#if texts.tool === 'find'}
      {#key on.id}<TextFind file={on} />{/key}
    {:else if texts.tool === 'case'}
      <p class="soft">{chosen ? 'Changes the selected text.' : 'Changes everything. Select some text to change only that.'}</p>
      {#each cases as [id, name]}<button onclick={() => run((t) => changeCase(t, id))} disabled={on.blank}>{name}</button>{/each}
    {:else if texts.tool === 'lines'}
      <p class="soft">{chosen ? 'Changes the selected lines.' : 'Changes every line. Select some lines to change only those.'}</p>
      {#each lines as [id, name]}<button onclick={() => run((t) => changeLines(t, id), true)} disabled={on.blank}>{name}</button>{/each}
      <button onclick={() => run(numberLines, true)} disabled={on.blank}>Number the lines</button>
      <button onclick={() => run(removeAccents)} disabled={on.blank}>Remove accents</button>
      <fieldset class="group">
        <legend>Add text to every line</legend>
        <label class="field">Before each line<input type="text" bind:value={typed.before} spellcheck="false"></label>
        <label class="field">After each line<input type="text" bind:value={typed.after} spellcheck="false"></label>
        <button onclick={() => run((t) => addAffixes(t, typed.before, typed.after), true)} disabled={on.blank || !typed.before && !typed.after}>Add to each line</button>
        {#if !on.blank && !typed.before && !typed.after}<p class="soft">Type what to add first.</p>{/if}
      </fieldset>
      <fieldset class="group">
        <legend>Join into one line</legend>
        <label class="field">Put between joined lines<input type="text" bind:value={typed.between} spellcheck="false"></label>
        <button onclick={() => run((t) => joinLines(t, typed.between), true)} disabled={on.blank}>Join the lines</button>
      </fieldset>
    {:else if texts.tool === 'view'}
      {#key on.id}<TextView file={on} />{/key}
    {:else if texts.tool === 'draft'}
      <TextDraft />
    {:else if texts.tool === 'format'}
      {#key on.id}<TextCheck file={on} />{/key}
    {:else if texts.tool === 'compare'}
      {#key on.id}<TextCompare file={on} />{/key}
    {:else if texts.tool === 'markdown'}
      {#key on.id}<TextMarkdown file={on} />{/key}
    {:else if texts.tool === 'encode'}
      {#key on.id}<TextEncode file={on} />{/key}
    {:else if texts.tool === 'filler'}
      <label class="field">Paragraphs<input type="number" min="1" max="100" bind:value={typed.paragraphs}></label>
      <p class="soft">Made-up Latin, put where the cursor is{chosen ? ', in place of the selected text' : ''}.</p>
      <button onclick={() => on.insert(placeholder(count))} disabled={on.blank}>Insert</button>
    {:else if texts.tool === 'details'}
      {#if on.blank}<p class="soft">Counted from the open text.</p>{/if}
      <dl>
        <dt>Words</dt><dd>{on.blank ? '–' : counts!.words.toLocaleString()}</dd>
        <dt>Characters</dt><dd>{on.blank ? '–' : counts!.characters.toLocaleString()}</dd>
        <dt>Without spaces</dt><dd>{on.blank ? '–' : counts!.withoutSpaces.toLocaleString()}</dd>
        <dt>Lines</dt><dd>{on.blank ? '–' : counts!.lines.toLocaleString()}</dd>
        <dt>Paragraphs</dt><dd>{on.blank ? '–' : counts!.paragraphs.toLocaleString()}</dd>
        <dt>Reading time</dt><dd>{on.blank ? '–' : counts!.words < 240 ? 'Under a minute' : `About ${Math.round(counts!.words / 240)} min`}</dd>
      </dl>
    {:else}
      <label class="field">File name<input type="text" bind:value={on.name} spellcheck="false"></label>
      <p class="soft">End it with .txt, .md, .csv or whatever suits the text.</p>
      <label class="field">Line endings<select value={on.eol} onchange={(e) => (on.eol = e.currentTarget.value as Eol)}><option value={'\n'}>Mac, Linux and web (LF)</option><option value={'\r\n'}>Windows (CRLF)</option></select></label>
      <p class="soft">Saved as UTF-8, which every current app reads.</p>
    {/if}
    {#if !file && started && texts.tool !== 'draft'}<button onclick={() => texts.create()}>New text</button>{/if}
  {/snippet}
</Shell>
{#snippet bar()}{#if file}<Bar undo={() => file.undo()} redo={() => file.redo()} canUndo={file.canUndo} canRedo={file.canRedo} {about} {actions} />{/if}{/snippet}
{#snippet about()}{#if file}
  <input class="name" type="text" aria-label="Name of the text" bind:value={file.name} spellcheck="false">
  <p class="result"><b>{fileSize(file.size)}</b> <span class="soft">{file.changed ? 'not saved' : 'saved'}</span></p>
{/if}{/snippet}
{#snippet actions()}{#if file}
  <button class="main" title={file.changed ? '' : 'Nothing to save yet.'} onclick={() => file.save()} disabled={!file.changed}>Save</button>
{/if}{/snippet}


<style>
  .views { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
  .views.both { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .views.both { --side: 24px; }
  .views.both :global(.editor) { border-right: 1px solid var(--line); }
  @media (max-width: 800px) { .views.both { grid-template: repeat(2, minmax(0, 1fr)) / minmax(0, 1fr); } .views.both :global(.editor) { border-right: 0; border-bottom: 1px solid var(--line); } }
  .bar { display: flex; align-items: center; gap: 20px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; }
  .zoom { margin-left: auto; display: flex; align-items: center; } .zoom button { border-color: transparent; background: none; padding: 4px 10px; } .size { min-width: 3em; text-align: center; font-variant-numeric: tabular-nums; }
  :global(.options input[type='text']) { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
</style>
