<script lang="ts">
  import { formatJson, formatXml, guessKind, parseCsv, separators, TextMistake, writeCsv, type Separator, type TextKind } from '../lib/formats';
  import { texts, type TextFile } from './texts.svelte';

  let { file }: { file: TextFile } = $props();
  let picked = $state<TextKind | null>(null), indent = $state('  '), to = $state<Separator>(',');
  let said = $state.raw<{ of: string; message: string; at?: number } | null>(null);
  const kind = $derived(picked ?? guessKind(file.name, file.text.slice(0, 1000)));
  const shown = $derived(said?.of === file.text ? said : null);

  /** Runs a job on the whole text and says how it went. */
  function run(job: (text: string) => { text?: string; message: string }) {
    try {
      const made = job(file.text);
      if (made.text !== undefined) file.replace(made.text, 0, 0);
      said = { of: file.text, message: made.message };
    } catch (e) {
      if (!(e instanceof TextMistake)) throw e;
      said = { of: file.text, message: `Line ${e.line}, column ${e.column}: ${e.message}`, at: e.at };
    }
  }
  const layout = (text: string, by: string) => (kind === 'xml' ? formatXml(text, by) : formatJson(text, by));
  const check = () => run((text) => {
    if (kind !== 'csv') { layout(text, ''); return { message: `No mistakes found. This is good ${kind.toUpperCase()}.` }; }
    const { uneven, rows, columns } = parseCsv(text);
    return { message: uneven ? `Line ${uneven.line} has ${uneven.cells} cells, where the first line has ${uneven.expected}.` : `No mistakes found: ${rows.length.toLocaleString('en')} rows, ${columns} columns.` };
  });
  const format = (by: string) => run((text) => ({ text: layout(text, by), message: 'Done.' }));
  const separate = () => run((text) => ({ text: writeCsv(parseCsv(text).rows, to) + (text.endsWith('\n') ? '\n' : ''), message: `Now separated by: ${separators[to].toLowerCase()}.` }));
  function show() { if (shown?.at === undefined) return; file.table = false; file.select(shown.at, Math.min(file.text.length, shown.at + 1)); }
</script>

<label class="field">Kind of text<select value={kind} onchange={(e) => { picked = e.currentTarget.value as TextKind; said = null; file.table = false; }}><option value="json">JSON</option><option value="xml">XML</option><option value="csv">CSV or TSV</option></select></label>
<button onclick={check}>Check</button>
<p role="status" class={{ soft: !shown }}>{shown?.message ?? 'Looks for mistakes and says which line they are on.'}</p>
{#if shown?.at !== undefined}<button onclick={show}>Go to the mistake</button>{/if}
{#if kind === 'csv'}
  <label class="check"><input type="checkbox" bind:checked={file.table}> Show as a table</label>
  <fieldset class="group">
    <legend>Separator</legend>
    <label class="field">Change the separator to<select bind:value={to}>{#each Object.entries(separators) as [value, label]}<option {value}>{label}</option>{/each}</select></label>
    <button onclick={separate}>Change separator</button>
  </fieldset>
{:else}
  <fieldset class="group">
    <legend>Layout</legend>
    <label class="field">Indent with<select bind:value={indent}><option value={'  '}>2 spaces</option><option value={'    '}>4 spaces</option><option value={'\t'}>Tab</option></select></label>
    <button onclick={() => format(indent)}>Format</button>
    {#if kind === 'json'}<button onclick={() => format('')}>Make compact</button>{/if}
  </fieldset>
{/if}
