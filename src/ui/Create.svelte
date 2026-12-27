<script lang="ts">
  import { pictureFile } from '../engine/picture-file';
  import { detectFormat, imageFromText } from '../lib/files';
  import { editor } from './store.svelte';

  let w = $state(1200), h = $state(800), fill = $state('color'), one = $state('#ffffff'), two = $state('#4a7fd6'), angle = $state('down'), text = $state(''), note = $state('');
  async function create() {
    note = '';
    const c = new OffscreenCanvas(w, h), ctx = c.getContext('2d')!;
    if (fill === 'color') ctx.fillStyle = one;
    if (fill === 'gradient') {
      const g = angle === 'down' ? ctx.createLinearGradient(0, 0, 0, h) : angle === 'across' ? ctx.createLinearGradient(0, 0, w, 0) : ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, one); g.addColorStop(1, two);
      ctx.fillStyle = g;
    }
    if (fill !== 'clear') ctx.fillRect(0, 0, w, h);
    let blob: Blob;
    try { blob = await pictureFile(c, 'That size is too large for this browser.'); } catch (e) { note = (e as Error).message; return; }
    const [item] = await editor.open([new File([blob], 'new.png')], true);
    if (item) item.fresh = true;
  }
  async function decode() {
    const bytes = imageFromText(text);
    if (!bytes) { note = 'This text is not an image in Base64.'; return; }
    note = '';
    text = '';
    await editor.open([new File([bytes], `image.${detectFormat(bytes)}`)], true);
  }
  const size = (v: number, was: number) => (v >= 1 && v <= 16000 ? Math.round(v) : was);
</script>

<div class="pair">
  <label class="field">Width<input type="number" min="1" max="16000" value={w} onchange={(e) => { w = size(e.currentTarget.valueAsNumber, w); e.currentTarget.value = String(w); }}></label>
  <label class="field">Height<input type="number" min="1" max="16000" value={h} onchange={(e) => { h = size(e.currentTarget.valueAsNumber, h); e.currentTarget.value = String(h); }}></label>
</div>
<label class="field">Fill with<select bind:value={fill}><option value="color">One color</option><option value="gradient">Gradient</option><option value="clear">Nothing (transparent)</option></select></label>
{#if fill !== 'clear'}<label class="color">{fill === 'gradient' ? 'From' : 'Color'}<input type="color" bind:value={one}></label>{/if}
{#if fill === 'gradient'}
  <label class="color">To<input type="color" bind:value={two}></label>
  <label class="field">Direction<select bind:value={angle}><option value="down">Downward</option><option value="across">Across</option><option value="corner">Corner to corner</option></select></label>
{/if}
<button onclick={create}>Create image</button>
<label class="field from">Or paste an image as Base64 text<textarea rows="4" bind:value={text} spellcheck="false" placeholder="data:image/png;base64,…"></textarea></label>
<button onclick={decode} disabled={!text.trim()}>Open Base64</button>
{#if note}<p role="alert">{note}</p>{/if}

<style>.from { border-top: 1px solid var(--line); padding-top: 14px; }</style>
