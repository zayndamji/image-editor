<script lang="ts">
  import { join } from '../engine/pool';
  import type { JoinOptions } from '../lib/join';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  let o = $state<JoinOptions>({ layout: 'row', gap: 0, columns: 3, background: '#ffffff', delay: 500 }), skip = $state<string[]>([]), busy = $state(false), note = $state('');
  const images = $derived(editor.items), chosen = $derived(images.filter((i) => !skip.includes(i.id)));
  function earlier(item: Item) {
    const list = [...editor.items], at = list.indexOf(item), before = list.indexOf(images[images.indexOf(item) - 1]);
    [list[before], list[at]] = [list[at], list[before]];
    editor.items = list;
  }
  async function run() {
    busy = true;
    note = '';
    try {
      const used = chosen.map((i) => i.id), bytes = await join(chosen.map((i) => ({ from: i, doc: editor.view(i) })), $state.snapshot(o));
      const [item] = await editor.open([new File([bytes], o.layout === 'animation' ? 'animation.gif' : 'joined.png')], true);
      if (item) { item.fresh = true; skip = [...skip, item.id]; } // so joining again doesn't include the result
      note = `Joined ${used.length} images into a new one. It is open now, ready to edit or save.`;
    } catch (e) { note = (e as Error).message; } finally { busy = false; }
  }
</script>

<label class="field">Arrange as<select bind:value={o.layout}><option value="row">A row</option><option value="column">A column</option><option value="grid">A grid</option><option value="animation">An animated GIF</option></select></label>
<fieldset>
  <legend>Images, in order</legend>
  {#each images as i, n (i.id)}
    <div class="line">
      <label><input type="checkbox" checked={!skip.includes(i.id)} onchange={(e) => { skip = e.currentTarget.checked ? skip.filter((s) => s !== i.id) : [...skip, i.id]; }}><img src={i.thumb} alt=""><span>{i.name}</span></label>
      {#if n}<button onclick={() => earlier(i)} aria-label="Move {i.name} earlier" title="Move earlier">Up</button>{/if}
    </div>
  {/each}
</fieldset>
{#if o.layout === 'grid'}<Slider label="Columns" normal={3} value={o.columns} min={1} max={12} onchange={(v) => (o.columns = v)} />{/if}
{#if o.layout === 'animation'}<Slider label="Time per image" normal={500} value={o.delay} min={20} max={5000} step={10} unit="ms" onchange={(v) => (o.delay = v)} />
{:else}<Slider label="Gap" normal={0} value={o.gap} min={0} max={30} unit="%" onchange={(v) => (o.gap = v)} />{/if}
<label class="color">Background<input type="color" value={o.background ?? '#ffffff'} disabled={o.background === null} oninput={(e) => (o.background = e.currentTarget.value)}></label>
<label class="check"><input type="checkbox" checked={o.background === null} onchange={(e) => (o.background = e.currentTarget.checked ? null : '#ffffff')}> Transparent background</label>
<button class="main" onclick={run} disabled={busy || chosen.length < 2}>{busy ? 'Joining…' : chosen.length < 2 ? 'Join images' : `Join ${chosen.length} images`}</button>
{#if chosen.length < 2}<p class="soft">Open at least two images to join them.</p>{/if}
<p role="status">{note}</p>

<style>
  fieldset { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .line { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 36px; } .line button { padding: 2px 8px; }
  .line label { display: flex; align-items: center; gap: 8px; min-width: 0; } .line span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  img { width: 28px; height: 28px; object-fit: contain; }
</style>
