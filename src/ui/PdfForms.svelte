<script lang="ts">
  import type { FormField } from '../lib/pdf-state';
  import { pdfs, type PdfFile } from './pdfs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  let failed = $state('');
  $effect(() => { if (file && !file.fields) pdfs.loadFields(file).catch((e) => (failed = e instanceof Error ? e.message : 'The form could not be read.')); });
  const boxes = $derived((file?.fields ?? []).flatMap((list, src) => list.map((field) => ({ ...field, key: `${src}/${field.name}` }))));
  const value = (box: FormField & { key: string }) => file?.state.values?.[box.key] ?? box.value;
  const set = (key: string, answer: string | boolean) => file?.change({ values: { ...file.state.values, [key]: answer } });
</script>

{#if !file}<p class="soft">The boxes of the PDF's form show here, to type in. Nothing to set until a PDF is open.</p>
{:else if failed}<p role="alert">{failed}</p>
{:else if !file.fields}<p class="soft" role="status">Reading the form…</p>
{:else if !boxes.length}<p class="soft">This PDF has no form boxes. To write on it anyway, use “Text, draw and sign”.</p>
{:else}
  {#each boxes as box (box.key)}
    {#if box.type === 'check'}
      <label class="check"><input type="checkbox" checked={value(box) === true} onchange={(e) => set(box.key, e.currentTarget.checked)}> {box.name}</label>
    {:else if box.type === 'radio'}
      <fieldset>
        <legend>{box.name}</legend>
        {#each box.options as option}<label class="check"><input type="radio" name={box.key} checked={value(box) === option} onchange={() => set(box.key, option)}> {option}</label>{/each}
      </fieldset>
    {:else if box.type === 'choice'}
      <label class="field">{box.name}<select value={value(box)} onchange={(e) => set(box.key, e.currentTarget.value)}>
        <option value="">Nothing</option>{#each box.options as option}<option value={option}>{option}</option>{/each}</select></label>
    {:else if box.multiline}
      <label class="field">{box.name}<textarea rows="3" maxlength={box.most} value={String(value(box))} onchange={(e) => set(box.key, e.currentTarget.value)}></textarea></label>
    {:else}
      <label class="field">{box.name}<input type="text" maxlength={box.most} value={String(value(box))} onchange={(e) => set(box.key, e.currentTarget.value)}></label>
    {/if}
  {/each}
  <p class="soft">The boxes can still be changed in other PDF readers.</p>
{/if}

<style>
  input[type='text'], textarea { width: 100%; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; }
</style>
