<script lang="ts" module>
  /** Kept while moving between tools. */
  const chosen = $state({ as: 'base64' as Coding });
</script>

<script lang="ts">
  import { decode, encode, hashes, type Coding } from '../lib/encode';
  import { encodeText } from '../lib/text';
  import type { TextFile } from './texts.svelte';

  let { file }: { file: TextFile } = $props();
  let problem = $state(''), made = $state.raw<{ of: string; list: [string, string][] } | null>(null);
  /** What is hashed: the selection, or the file as it would be saved. */
  const part = $derived(file.hasSelection ? file.text.slice(file.selection.from, file.selection.to) : file.text);
  const hashed = $derived(made && made.of === part ? made.list : null);

  function change(run: (t: string, as: Coding) => string) {
    problem = '';
    try { file.change((t) => run(t, chosen.as)); } catch (e) { problem = (e as Error).message; }
  }
  async function hash() {
    problem = '';
    if (!globalThis.crypto?.subtle) { problem = 'This browser only works out hashes on pages opened over HTTPS.'; return; }
    const of = part;
    made = { of, list: await hashes(encodeText(of, file.eol)) };
  }
</script>

<fieldset class="group first">
  <legend>Encode and decode</legend>
  <label class="field">Kind<select bind:value={chosen.as} onchange={() => (problem = '')}><option value="base64">Base64</option><option value="url">URL (percent signs)</option><option value="html">HTML (&amp;amp; and the like)</option></select></label>
  <p class="soft">{file.hasSelection ? 'Changes the selected text.' : 'Changes everything. Select some text to change only that.'}</p>
  <div class="pair"><button onclick={() => change(encode)} disabled={file.blank}>Encode</button><button onclick={() => change(decode)} disabled={file.blank}>Decode</button></div>
</fieldset>
{#if problem}<p role="alert">{problem}</p>{/if}
<fieldset class="group">
  <legend>Hashes</legend>
  <p class="soft">Of {file.hasSelection ? 'the selected text' : 'the whole text, as it would be saved'}.</p>
  <button onclick={hash} disabled={file.blank}>Work out hashes</button>
  {#each hashed ?? [] as [name, value]}
    <label class="field">{name}<input type="text" class="code" readonly {value} onfocus={(e) => e.currentTarget.select()}></label>
  {/each}
</fieldset>

<style>
  .code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; }
</style>
