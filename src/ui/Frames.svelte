<script lang="ts">
  import { Cancelled, encode } from '../engine/pool';
  import type { Animation } from '../lib/doc';
  import Slider from './Slider.svelte';
  import { editor, outputOf, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let done = $state(-1), note = $state('');
  const doc = $derived(editor.view(item)), a = $derived(doc.animation), out = $derived(item.output ? outputOf(item, item.output) : item.format);
  const set = (c: Partial<Animation>) => editor.edit(`animation-${Object.keys(c)}`, (d) => ({ ...d, animation: { ...d.animation, ...c } }));
  async function every() {
    const files = [], doc = editor.view(item), digits = String(item.frames).length;
    note = '';
    try {
      for (let frame = 0; frame < item.frames; frame++) {
        done = frame;
        const r = await encode(`frames-${item.id}`, { limit: null, from: item, to: 'png', doc: { ...doc, animation: { ...doc.animation, frame } }, settings: { ...editor.settings, mode: 'quality', lossless: true } }, true);
        files.push({ name: `frame-${String(frame + 1).padStart(digits, '0')}.png`, data: new Uint8Array(await r.blob.arrayBuffer()) });
      }
      editor.saveZip(files, `${item.name.replace(/\.[^.]+$/, '')}-frames.zip`);
    } catch (e) { if (!(e instanceof Cancelled)) note = (e as Error).message; } finally { done = -1; }
  }
</script>

{#if item.frames > 1}
  <Slider label="Frame" value={a.frame + 1} min={1} max={item.frames} onchange={(v) => set({ frame: v - 1 })} />
  <p class="soft">This is the frame you see while editing, and the one saved in formats other than GIF.</p>
  <Slider label="Speed" value={a.speed} min={25} max={400} step={5} unit="%" onchange={(speed) => set({ speed })} />
  <label class="check"><input type="checkbox" checked={a.reverse} onchange={(e) => set({ reverse: e.currentTarget.checked })}> Play backwards</label>
  {#if out !== 'gif'}<p>Only GIF keeps the animation. Choose GIF under Compress and convert.</p>{/if}
  <button onclick={every} disabled={done >= 0}>{done >= 0 ? `Frame ${done + 1} of ${item.frames}…` : `Save all ${item.frames} frames as a zip`}</button>
{:else}
  <p>This image doesn't move. Open an animated GIF to change its speed or save its frames.</p>
  <p class="soft">To make an animation from several images, use Join images.</p>
{/if}
{#if note}<p role="alert">{note}</p>{/if}
