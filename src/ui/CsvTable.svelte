<script lang="ts">
  import { parseCsv, TextMistake } from '../lib/formats';
  import Rows from './Rows.svelte';

  let { text, name }: { text: string; name: string } = $props();
  let heading = $state(true);
  const read = $derived.by(() => {
    try { return { csv: parseCsv(text), problem: '' }; } catch (e) { return { csv: null, problem: `Line ${(e as TextMistake).line}: ${(e as Error).message}` }; }
  });
  const rows = $derived(read.csv?.rows ?? []), start = $derived(heading && rows.length ? 1 : 0);
  /** Columns are as wide as their longest cell near the top, within reason. */
  const widths = $derived.by(() => {
    const widest = Array.from({ length: Math.min(read.csv?.columns ?? 0, 200) }, () => 4);
    for (const row of rows.slice(0, 200)) for (let i = 0; i < widest.length; i++) widest[i] = Math.max(widest[i], Math.min(40, row[i]?.length ?? 0));
    return widest;
  });
  const columns = $derived(`7ch ${widths.map((w) => `${w + 3}ch`).join(' ')}`);
  const width = $derived(`${widths.reduce((sum, w) => sum + w + 3, 7)}ch`);
</script>

{#if read.csv}
  <div class="table" role="table" aria-label="{name} as a table" aria-rowcount={rows.length}>
    <Rows count={rows.length - start} height={29} {width}>
      {#snippet head()}
        {#if start}
          <div class="line" role="row" aria-rowindex="1" style:grid-template-columns={columns}>
            <span class="number" role="columnheader" aria-label="Row"></span>
            {#each widths as _, i}<span role="columnheader" title={rows[0][i]}>{rows[0][i] ?? ''}</span>{/each}
          </div>
        {/if}
      {/snippet}
      {#snippet row(i)}
        <div class="line" role="row" aria-rowindex={i + start + 1} style:grid-template-columns={columns}>
          <span class="number" role="rowheader">{i + 1}</span>
          {#each widths as _, c}<span role="cell" title={rows[i + start][c]}>{rows[i + start][c] ?? ''}</span>{/each}
        </div>
      {/snippet}
    </Rows>
  </div>
  <div class="about">
    <span class="soft">{rows.length.toLocaleString('en')} rows, {read.csv.columns} columns{read.csv.columns > 200 ? ', showing 200' : ''}</span>
    <label class="check"><input type="checkbox" bind:checked={heading}> First row is a heading</label>
  </div>
{:else}<p class="bad" role="alert">{read.problem}</p>{/if}

<style>
  .table { flex: 1; min-height: 0; display: flex; flex-direction: column; font-variant-numeric: tabular-nums; }
  .line { display: grid; height: 29px; border-bottom: 1px solid var(--line); }
  .line span { padding: 0 1ch; line-height: 28px; white-space: pre; overflow: hidden; text-overflow: ellipsis; border-right: 1px solid var(--line); }
  [role='columnheader'] { font-weight: 600; }
  .number { color: var(--soft); text-align: right; font-weight: 400; }
  .about { display: flex; flex-wrap: wrap; gap: 4px 20px; padding: 6px 12px; background: var(--panel); border-top: 1px solid var(--line); }
  .bad { margin: auto; padding: 24px; }
</style>
