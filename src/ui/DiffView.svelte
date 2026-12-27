<script lang="ts">
  import { compareTexts, wordDiff } from '../lib/diff';
  import Rows from './Rows.svelte';

  let { first, second, names, ignoreSpaces, same = 'The two texts are the same.' }: { first: string; second: string; names: [string, string]; ignoreSpaces: boolean; same?: string } = $props();
  const result = $derived(compareTexts(first, second, { ignoreSpaces }));
  let at = $state(-1), jump = $state.raw<{ to: number } | null>(null);
  $effect(() => { void result; at = -1; jump = null; });
  const longest = $derived(result.rows.reduce((n, r) => Math.max(n, r.text.length), 0));
  const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'line' : 'lines'}`;
  function go(step: 1 | -1) {
    const all = result.blocks.length;
    at = at < 0 && step < 0 ? all - 1 : (at + step + all) % all;
    jump = { to: result.blocks[at] };
  }
  const signs = { same: '', out: '−', in: '+' }, said = { same: '', out: 'Removed: ', in: 'Added: ' };
</script>

<section class="compare" aria-label="Comparison">
  <div class="summary">
    <span role="status">{result.blocks.length ? `${count(result.removed)} removed, ${result.added.toLocaleString('en')} added` : same}</span>
    <span class="steps"><button onclick={() => go(-1)} disabled={!result.blocks.length} aria-label="Previous difference">Previous</button><button onclick={() => go(1)} disabled={!result.blocks.length} aria-label="Next difference">Next</button></span>
    <span class="soft key">− only in {names[0]}, + only in {names[1]}{at >= 0 ? `. Difference ${at + 1} of ${result.blocks.length}` : ''}</span>
  </div>
  <Rows count={result.rows.length} height={21} width="{longest + 16}ch" {jump}>
    {#snippet row(i)}
      {const r = $derived(result.rows[i])}
      <div class="line {r.kind}">
        <span class="number" aria-hidden="true">{r.a ?? ''}</span><span class="number" aria-hidden="true">{r.b ?? ''}</span><span class="sign" aria-hidden="true">{signs[r.kind]}</span>
        <span class="text"><span class="unseen">{said[r.kind]}</span>{#if r.other === undefined}{r.text}{:else}{#each wordDiff(r.text, r.other) as [piece, marked]}{#if marked}<mark>{piece}</mark>{:else}{piece}{/if}{/each}{/if}</span>
      </div>
    {/snippet}
  </Rows>
</section>

<style>
  .compare { min-height: 0; min-width: 0; display: flex; flex-direction: column; }
  .compare :global(.scroll) { font: 13px/21px ui-monospace, Menlo, Consolas, monospace; tab-size: 4; }
  .summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; padding: 4px 12px; background: var(--panel); border-bottom: 1px solid var(--line); }
  .steps { display: flex; gap: 6px; margin-left: auto; } .key { flex-basis: 100%; }
  .line { display: flex; height: 21px; white-space: pre; --tint: transparent; background: var(--tint); }
  .out { --tint: light-dark(#fbe3e1, #482527); } .in { --tint: light-dark(#dcf2df, #1f3d29); }
  .number { flex: none; width: 6ch; text-align: right; padding-right: 1ch; color: var(--soft); }
  .sign { flex: none; width: 2ch; text-align: center; border-left: 1px solid var(--line); font-weight: 700; }
  .steps button { padding-block: 3px; }
  @media (max-width: 800px) { .key { display: none; } .summary { flex-wrap: nowrap; } }
  mark { color: inherit; } .out mark { background: light-dark(#f2aca6, #83393c); } .in mark { background: light-dark(#a3dcab, #2f6b43); }
</style>
