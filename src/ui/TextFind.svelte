<script lang="ts" module>
  /** Kept while moving between tools. */
  const asked = $state({ query: '', to: '', matchCase: false, words: false, pattern: false });
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { startPattern } from '../engine/pattern';
  import { patternProblem, type PatternJob, type PatternResult } from '../lib/pattern';
  import { findAll, replaceAll } from '../lib/text';
  import { texts, type TextFile } from './texts.svelte';

  let { file }: { file: TextFile } = $props();
  let note = $state(''), problem = $state(''), found = $state.raw<[number, number][]>([]), busy = $state(false);
  /** After one replacement, the next match to show. */
  let after = -1, job: ReturnType<typeof startPattern> | undefined;
  const at = $derived(found.findIndex(([from, end]) => from === file.selection.from && end === file.selection.to));
  const options = () => ({ matchCase: asked.matchCase, words: asked.words });

  /** Runs a pattern, dropping the one before. Gives nothing if it was dropped or failed. */
  async function run(wanted: PatternJob): Promise<PatternResult | undefined> {
    job?.stop();
    const mine = (job = startPattern(wanted));
    busy = true;
    try {
      const result = await mine.done;
      if (job === mine) { busy = false; return result; }
    } catch (e) {
      if (job === mine) { busy = false; problem = (e as Error).message; }
    }
  }
  function show(all: [number, number][]) {
    found = all;
    const next = after < 0 ? undefined : all.find((f) => f[0] >= after);
    after = -1;
    if (next) file.select(...next);
  }
  $effect(() => {
    const text = file.text, { query, pattern } = asked, how = options();
    untrack(() => {
      found = [];
      problem = '';
      if (!pattern) return show(findAll(text, query, how));
      problem = query ? patternProblem(query, how) : '';
      if (problem || !query) return;
      void run({ kind: 'find', text, query, to: '', ...how }).then((r) => { if (r && 'found' in r) show(r.found); });
    });
    return () => { job?.stop(); job = undefined; busy = false; };
  });
  $effect(() => { texts.marks = { file, query: asked.query, list: found, at }; });
  $effect(() => () => { texts.marks = null; });
  const fresh = () => { note = ''; };
  function next(step: 1 | -1) {
    note = '';
    if (!found.length) return;
    const { from, to } = file.selection;
    const i = at >= 0 ? at + step : step > 0 ? found.findIndex((f) => f[0] >= to) : found.findLastIndex((f) => f[1] <= from);
    file.select(...found[(i < 0 && step > 0 ? 0 : i + found.length) % found.length]);
  }
  async function replaceOne() {
    note = '';
    if (at < 0) return next(1);
    const [from, end] = found[at], text = file.text;
    let made: string, stop: number;
    if (asked.pattern) {
      const r = await run({ kind: 'one', text, query: asked.query, to: asked.to, at: from, ...options() });
      if (!r || !('end' in r) || file.text !== text) return;
      made = r.text; stop = r.end;
    } else { made = text.slice(0, from) + asked.to + text.slice(end); stop = from + asked.to.length; }
    // A match of no length would be found again in the same place.
    after = end > from ? stop : stop + 1;
    file.replace(made, stop, stop);
  }
  async function replaceEvery() {
    const text = file.text;
    let made: string, count: number;
    if (asked.pattern) {
      const r = await run({ kind: 'all', text, query: asked.query, to: asked.to, ...options() });
      if (!r || !('count' in r) || file.text !== text) return;
      made = r.text; count = r.count;
    } else { made = replaceAll(text, asked.query, asked.to, options()); count = found.length; }
    file.replace(made, 0, 0);
    note = `Replaced ${count}.`;
  }
</script>

<label class="field">Find<input type="text" bind:value={asked.query} oninput={fresh} spellcheck="false" onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(e.shiftKey ? -1 : 1); } }}></label>
<label class="field">Replace with<input type="text" bind:value={asked.to} spellcheck="false"></label>
<label class="check"><input type="checkbox" bind:checked={asked.matchCase} onchange={fresh}> Match capital letters</label>
<label class="check"><input type="checkbox" bind:checked={asked.words} onchange={fresh}> Whole words only</label>
<label class="check"><input type="checkbox" bind:checked={asked.pattern} onchange={fresh}> Use a pattern (regular expression)</label>
{#if asked.pattern}<p class="soft">For example \d+ finds numbers. In “Replace with”, $1 is the first part in brackets and \n starts a new line.</p>{/if}
<p class="soft" role="status">{problem || note || (!asked.query ? 'Type something to find.' : file.blank ? 'Open a text to search it.' : busy ? 'Looking…' : at >= 0 ? `${at + 1} of ${found.length}` : `${found.length} found`)}</p>
<div class="pair">
  <button onclick={() => next(-1)} disabled={!found.length}>Previous</button><button onclick={() => next(1)} disabled={!found.length}>Next</button>
  <button onclick={replaceOne} disabled={!found.length || busy || file.blank}>Replace</button><button onclick={replaceEvery} disabled={!found.length || busy || file.blank}>Replace all</button>
</div>
