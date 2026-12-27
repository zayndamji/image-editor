<script lang="ts">
  import { pdfs, type PdfFile } from './pdfs.svelte';
  import { tabs } from './tabs.svelte';

  let { file }: { file: PdfFile | null } = $props();
  const page = $derived(file?.state.pages[Math.min(file.page, file.state.pages.length - 1)]);
  const marks = $derived((file?.state.marks ?? []).filter((m) => m.page === page?.id));
  const picked = $derived(marks.find((m) => m.id === file?.picked));
  const ready = $derived(pdfs.pen.mode === 'text' ? !!pdfs.pen.text.trim() : !!pdfs.pen.picture);
  const name = (m: (typeof marks)[number]) => (m.kind === 'text' ? m.text : m.kind === 'draw' ? 'Drawing' : 'Picture');
  async function choose(input: HTMLInputElement) {
    const [chosen] = input.files ?? [];
    input.value = '';
    if (chosen) tabs.message = await pdfs.pickPicture(chosen);
  }
</script>

{#if file && picked}
  <fieldset class="group first">
    <legend>Selected {picked.kind === 'draw' ? 'drawing' : picked.kind}</legend>
    {#if picked.kind === 'text'}
      <label class="field">Text on the page<textarea rows="2" value={picked.text} oninput={(e) => file.setMark(picked.id, { text: e.currentTarget.value })}></textarea></label>
      <label class="field">Size<input type="number" min="4" max="200" value={picked.size} oninput={(e) => { if (+e.currentTarget.value >= 4) file.setMark(picked.id, { size: +e.currentTarget.value }); }}></label>
      <label class="color">Color of the text <input type="color" value={picked.color} oninput={(e) => file.setMark(picked.id, { color: e.currentTarget.value })}></label>
    {/if}
    <div class="pair"><button onclick={() => file.removeMark(picked.id)}>Delete</button><button onclick={() => (file.picked = null)}>Done</button></div>
  </fieldset>
{/if}
<fieldset>
  <legend>Add</legend>
  <label class="check"><input type="radio" value="text" bind:group={pdfs.pen.mode}> Text</label>
  <label class="check"><input type="radio" value="draw" bind:group={pdfs.pen.mode}> Drawing or a signature by hand</label>
  <label class="check"><input type="radio" value="picture" bind:group={pdfs.pen.mode}> Signature or other picture</label>
</fieldset>
{#if pdfs.pen.mode === 'text'}
  <label class="field">Words to add<textarea rows="2" bind:value={pdfs.pen.text}></textarea></label>
  <label class="field">Text size<input type="number" min="4" max="200" bind:value={pdfs.pen.size}></label>
{:else if pdfs.pen.mode === 'draw'}
  <label class="field">Line width<input type="number" min="0.5" max="40" step="0.5" bind:value={pdfs.pen.width}></label>
{:else}
  <label class="file">{pdfs.pen.picture?.name ?? 'Choose a picture'}<input type="file" accept="image/*" onchange={(e) => choose(e.currentTarget)}></label>
  <label class="field">Width in points<input type="number" min="10" max="2000" bind:value={pdfs.pen.pictureWidth}></label>
{/if}
{#if pdfs.pen.mode !== 'picture'}<label class="color">Color <input type="color" bind:value={pdfs.pen.color}></label>{/if}
{#if pdfs.pen.mode === 'draw'}
  <p class="soft">Drag on the page to draw.</p>
{:else}
  <button onclick={() => pdfs.place(file!)} disabled={!file || !ready}>Put in the middle of the page</button>
  {#if file && !ready}<p class="soft">{pdfs.pen.mode === 'text' ? 'Type the words first.' : 'Choose a picture first.'}</p>{/if}
  <p class="soft">Or click the page where it goes. Drag it to move it. With the keyboard, Tab to it and use the arrows.</p>
{/if}
{#if marks.length}
  <ul aria-label="On this page">
    {#each marks as m, i (m.id)}
      <li><button class="pick" aria-pressed={file!.picked === m.id} onclick={() => (file!.picked = m.id)}>{name(m)}</button><button onclick={() => file!.removeMark(m.id)} aria-label="Remove {name(m)}, item {i + 1}">Remove</button></li>
    {/each}
  </ul>
{/if}

<style>
  textarea, input[type='number'] { width: 100%; border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; resize: vertical; }
  ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--line); }
  .pick { flex: 1; min-width: 0; text-align: left; border-color: transparent; background: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
