<script lang="ts">
  import { shapeNames, templates, type Piece, type Shape } from '../lib/collage';
  import { collage } from './collage-state.svelte';
  import Slider from './Slider.svelte';
  import { editor } from './store.svelte';

  const used = $derived(editor.items.filter((i) => !collage.skip.includes(i.id)));
  const chosen = $derived(collage.pieces.find((p) => p.id === collage.chosen));
  let busy = $state(false), note = $state('');
  const change = (label: string, to: Partial<Piece>) => collage.change(label, { ...chosen!, ...to });
  async function make() {
    busy = true;
    note = '';
    try {
      // The maker is only loaded once a collage is made.
      const { makeCollage } = await import('../engine/collage');
      const list = collage.pieces.map((piece) => { const item = editor.items.find((i) => i.id === piece.id)!; return { from: item, doc: editor.view(item), piece }; });
      const blob = await makeCollage(list, collage.size, collage.look);
      editor.tool = 'compress';
      const [item] = await editor.open([new File([blob], 'collage.png')], true);
      if (item) { item.fresh = true; collage.skip = [...collage.skip, item.id]; }
    } catch (e) { note = (e as Error).message; } finally { busy = false; }
  }
  const whole = (v: number) => (v >= 200 && v <= 8000 ? Math.round(v) : collage.longest);
</script>

<fieldset class="templates"><legend>Layout</legend>
  {#each templates as t}<button aria-pressed={collage.template === t.id} onclick={() => collage.use(t.id)}>{t.name}</button>{/each}
</fieldset>
<p class="soft">Drag a picture to move it. The two dots resize and turn it.</p>
<div class="pair">
  <label class="field">Shape<select value={collage.shape} onchange={(e) => collage.reshape(e.currentTarget.value as Shape)}>{#each shapeNames as s}<option>{s}</option>{/each}</select></label>
  <label class="field">Longest side, px<input type="number" min="200" max="8000" value={collage.longest} onchange={(e) => { collage.longest = whole(e.currentTarget.valueAsNumber); e.currentTarget.value = String(collage.longest); }}></label>
</div>
<p class="soft">{collage.size.w} × {collage.size.h} px</p>
<Slider label="Gap" normal={2} value={collage.gap} min={0} max={15} step={0.5} unit="%" onchange={(v) => (collage.gap = v)} />
<Slider label="Round corners" normal={0} value={collage.radius} min={0} max={50} unit="%" onchange={(v) => (collage.radius = v)} />
<label class="color">Background<input type="color" value={collage.background ?? '#ffffff'} disabled={collage.background === null} oninput={(e) => (collage.background = e.currentTarget.value)}></label>
<label class="check"><input type="checkbox" checked={collage.background === null} onchange={(e) => (collage.background = e.currentTarget.checked ? null : '#ffffff')}> Transparent background</label>
{#if chosen}
  <div class="group">
    <p><b>{editor.items.find((i) => i.id === chosen.id)?.name}</b></p>
    <Slider label="Picture width" value={Math.round(chosen.w * 100)} min={5} max={200} unit="%" onchange={(v) => change('width', { w: v / 100 })} />
    <Slider label="Picture height" value={Math.round(chosen.h * 100)} min={5} max={200} unit="%" onchange={(v) => change('height', { h: v / 100 })} />
    <Slider label="Angle" normal={0} value={chosen.angle} min={-180} max={180} unit="°" onchange={(angle) => change('angle', { angle })} />
    <button onclick={() => collage.front(chosen.id)}>Bring to front</button>
  </div>
{/if}
<fieldset class="pictures"><legend>Pictures</legend>
  {#each editor.items as i (i.id)}
    <label><input type="checkbox" checked={!collage.skip.includes(i.id)} onchange={(e) => { collage.skip = e.currentTarget.checked ? collage.skip.filter((s) => s !== i.id) : [...collage.skip, i.id]; }}><img src={i.thumb} alt=""><span>{i.name}</span></label>
  {/each}
</fieldset>
{#if note}<p role="alert">{note}</p>{/if}
<div class="apply">
  <button class="main" onclick={make} disabled={busy || !used.length}>{busy ? 'Making…' : 'Make collage'}</button>
  <button onclick={() => collage.undo()} disabled={!collage.past.length}>Undo</button>
</div>

<style>
  .templates { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .templates legend { grid-column: 1 / -1; }
  .pictures { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .pictures label { display: flex; align-items: center; gap: 8px; min-height: 36px; min-width: 0; } .pictures span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  img { width: 28px; height: 28px; object-fit: contain; }
  p { margin: 0; }
</style>
