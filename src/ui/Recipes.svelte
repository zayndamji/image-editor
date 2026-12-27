<script lang="ts">
  import { fillName } from '../lib/names';
  import { layout } from '../lib/layout';
  import { makeRecipe, recipeWords } from '../lib/recipes';
  import { editor, today, usualPattern, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let name = $state(''), note = $state('');
  const current = $derived(makeRecipe('', item.doc, item.output ?? editor.settings, item.w, item.h));
  const example = $derived.by(() => {
    const dot = item.name.lastIndexOf('.'), { out } = layout(item.doc, item.w, item.h);
    return fillName(editor.pattern, { name: dot > 0 ? item.name.slice(0, dot) : item.name, number: editor.items.indexOf(item) + 1, of: editor.items.length, date: today(), width: out.w, height: out.h });
  });
  function keep() {
    const called = name.trim();
    if (!called) return;
    const replaced = editor.recipes.some((r) => r.name === called);
    editor.setRecipes([...editor.recipes.filter((r) => r.name !== called), makeRecipe(called, item.doc, item.output ?? editor.settings, item.w, item.h)]);
    note = replaced ? `${called} was replaced.` : `${called} was saved.`;
    name = '';
  }
</script>

{#if !item.video}
  <p>A recipe keeps the applied edits of this image and the format, to use on other images.</p>
  <p class="soft">It would hold: {recipeWords(current)}</p>
  <form onsubmit={(e) => { e.preventDefault(); keep(); }}>
    <label class="field">Name of the recipe<input type="text" maxlength="60" bind:value={name}></label>
    <button disabled={!name.trim() || item.blank}>Save recipe</button>
  </form>
  <p class="soft">Drawings, covered areas, pictures on top, your own fonts, animation frames and the location are not kept. Recipes stay in this browser.</p>
  {#if note}<p role="status">{note}</p>{/if}
  {#if editor.recipes.length}
    <ul aria-label="Saved recipes">
      {#each editor.recipes as r (r.name)}
        <li>
          <b>{r.name}</b><span class="soft">{recipeWords(r)}</span>
          <div>
            <button onclick={() => editor.useRecipe(r, false)} disabled={item.blank}>Use on this image</button>
            {#if editor.items.length > 1}<button onclick={() => editor.useRecipe(r, true)}>Use on all {editor.items.length}</button>{/if}
            <button class="quiet" aria-label="Delete {r.name}" onclick={() => editor.setRecipes(editor.recipes.filter((x) => x !== r))}>Delete</button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  <h3>File names</h3>
{/if}
<label class="field">Name saved files like this<input type="text" maxlength="120" value={editor.pattern} oninput={(e) => editor.setPattern(e.currentTarget.value)}></label>
<p class="soft">{'{name}'} is the file's own name, {'{number}'} its place among the open files, {'{date}'} today, {'{size}'} its width and height.</p>
{#if !item.blank}<p>This file would be <b>{example}</b></p>{/if}
{#if editor.pattern !== usualPattern}<button onclick={() => editor.setPattern(usualPattern)}>Back to the file's own name</button>{/if}

<style>
  p { margin: 0; overflow-wrap: anywhere; } h3 { font-size: inherit; font-weight: 600; margin: 0 0 -6px; border-top: 1px solid var(--line); padding-top: 14px; }
  form { display: grid; gap: 8px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: grid; gap: 4px; border-top: 1px solid var(--line); padding: 10px 0; overflow-wrap: anywhere; }
  li div { display: flex; flex-wrap: wrap; gap: 6px; } li button { padding: 4px 10px; }
  .quiet { margin-left: auto; border-color: transparent; background: none; color: var(--soft); }
</style>
