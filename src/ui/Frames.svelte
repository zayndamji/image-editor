<script lang="ts">
  import { Cancelled, encode } from '../engine/pool';
  import { timing } from '../engine/source';
  import { insertFrames, listOf, moveFrame, removeFrame, setDelay } from '../lib/animation';
  import type { Animation, FrameRef, Picture } from '../lib/doc';
  import { readPicture } from './picture';
  import Slider from './Slider.svelte';
  import { editor, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let done = $state(-1), note = $state(''), adding = $state(false);
  let file = $state.raw<{ delays: number[]; loops: number; small: ImageBitmap[] } | null>(null);
  const doc = $derived(editor.view(item)), a = $derived(doc.animation), list = $derived(listOf(a.frames, item.frames));
  const chosen = $derived(Math.min(a.frame, list.length - 1));
  const time = (f: FrameRef) => Math.round(f.delay ?? (typeof f.at === 'number' ? file?.delays[f.at] ?? 100 : 100));

  $effect(() => {
    const { source, format, frames } = item;
    let live = true, made: ImageBitmap[] = [];
    file = null;
    if (item.blank) return;
    timing(source, format, frames).then((t) => {
      made = t.small;
      if (live) file = t; else for (const b of made) b.close();
    }, (e) => { if (live) note = (e as Error).message; });
    return () => { live = false; for (const b of made) b.close(); };
  });

  const set = (c: Partial<Animation>) => editor.edit(`animation-${Object.keys(c)}`, (d) => ({ ...d, animation: { ...d.animation, ...c } }));
  /** A change to the list of this image only: another image has other frames. */
  function change(label: string, run: (list: FrameRef[]) => FrameRef[], frame = chosen) {
    editor.edit(`frames-${label}`, (d, i) => (i === item ? { ...d, animation: { ...d.animation, frames: run(listOf(d.animation.frames, item.frames)), frame } } : d));
  }
  const move = (by: number) => change(`move-${Date.now()}`, (l) => moveFrame(l, chosen, by), Math.max(0, Math.min(list.length - 1, chosen + by)));
  function newTime(e: Event & { currentTarget: HTMLInputElement }, every: boolean) {
    const v = Math.round(e.currentTarget.valueAsNumber);
    if (v >= 20 && v <= 60000) change(every ? 'all-times' : `time-${chosen}`, (l) => setDelay(l, every ? -1 : chosen, v));
    else e.currentTarget.value = String(time(list[chosen]));
  }
  async function add(files: File[]) {
    note = '';
    adding = true;
    const pictures: Picture[] = [], failed: string[] = [];
    for (const f of files) {
      try { pictures.push(await readPicture(f, Math.max(item.w, item.h))); } catch { failed.push(`${f.name} could not be opened.`); }
    }
    adding = false;
    note = failed.join(' ');
    if (pictures.length) change(`add-${Date.now()}`, (l) => insertFrames(list.length > 1 ? l : setDelay(l, -1, 500), chosen, pictures.map((at) => ({ at, delay: list.length > 1 ? time(list[chosen]) : 500 }))), chosen + 1);
  }

  /** Draws the small copy of a frame. */
  const picture = (f: FrameRef) => (canvas: HTMLCanvasElement) => {
    if (typeof f.at === 'number') {
      const b = file?.small[f.at];
      if (!b) return;
      canvas.width = b.width; canvas.height = b.height;
      canvas.getContext('2d')!.drawImage(b, 0, 0);
    } else {
      const k = Math.min(1, 96 / Math.max(f.at.width, f.at.height)), whole = new OffscreenCanvas(f.at.width, f.at.height);
      whole.getContext('2d')!.putImageData(new ImageData(f.at.data, f.at.width, f.at.height), 0, 0);
      canvas.width = Math.max(1, f.at.width * k); canvas.height = Math.max(1, f.at.height * k);
      canvas.getContext('2d')!.drawImage(whole, 0, 0, canvas.width, canvas.height);
    }
  };

  async function every() {
    const files = [], doc = editor.view(item), count = list.length, digits = String(count).length;
    note = '';
    try {
      for (let frame = 0; frame < count; frame++) {
        done = frame;
        const r = await encode(`frames-${item.id}`, { limit: null, from: item, to: 'png', doc: { ...doc, animation: { ...doc.animation, frame } }, settings: { ...editor.settings, mode: 'quality', lossless: true, still: true } }, true);
        files.push({ name: `frame-${String(frame + 1).padStart(digits, '0')}.png`, data: new Uint8Array(await r.blob.arrayBuffer()) });
      }
      editor.saveZip(files, `${item.name.replace(/\.[^.]+$/, '')}-frames.zip`);
    } catch (e) { if (!(e instanceof Cancelled)) note = (e as Error).message; } finally { done = -1; }
  }
</script>

{#snippet adder()}
  <label class="file">{adding ? 'Opening…' : 'Add pictures as frames'}<input type="file" accept="image/*,.svg" multiple disabled={adding || item.blank} onchange={(e) => { void add([...e.currentTarget.files!]); e.currentTarget.value = ''; }}></label>
{/snippet}

{#if item.blank}
  <p>Changes the frames, their times and the speed of an animated GIF, WebP or PNG.</p>
  {@render adder()}
{:else if list.length > 1}
  <p><b>Frame {chosen + 1} of {list.length}</b></p>
  <label class="field">Time of this frame in ms<input type="number" min="20" max="60000" value={time(list[chosen])} onchange={(e) => newTime(e, false)}></label>
  <div class="pair">
    <button onclick={() => move(-1)} disabled={chosen === 0}>Move earlier</button>
    <button onclick={() => move(1)} disabled={chosen === list.length - 1}>Move later</button>
    <button onclick={() => change(`remove-${Date.now()}`, (l) => removeFrame(l, chosen), Math.min(chosen, list.length - 2))}>Remove frame</button>
    <button onclick={() => set({ frame: (chosen + 1) % list.length })}>Next frame</button>
  </div>
  {@render adder()}
  <label class="field">Time for every frame in ms<input type="number" min="20" max="60000" placeholder="Each keeps its own" onchange={(e) => { if (e.currentTarget.value) newTime(e, true); }}></label>
  <Slider label="Speed" normal={100} value={a.speed} min={25} max={400} step={5} unit="%" onchange={(speed) => set({ speed })} />
  <label class="check"><input type="checkbox" checked={a.reverse} onchange={(e) => set({ reverse: e.currentTarget.checked })}> Play backwards</label>
  <label class="check"><input type="checkbox" checked={a.unique ?? false} onchange={(e) => set({ unique: e.currentTarget.checked })}> Drop repeated frames (the one before lasts longer)</label>
  <label class="field">Plays
    <select value={String(a.loops ?? 'same')} onchange={(e) => set({ loops: e.currentTarget.value === 'same' ? undefined : Number(e.currentTarget.value) })}>
      <option value="same">As the file does{file && item.frames > 1 ? ` (${file.loops || 'without end'})` : ''}</option>
      <option value="0">Without end</option><option value="1">Once</option><option value="2">2 times</option><option value="3">3 times</option><option value="5">5 times</option><option value="10">10 times</option>
    </select>
  </label>
  <button onclick={every} disabled={done >= 0}>{done >= 0 ? `Frame ${done + 1} of ${list.length}…` : `Save all ${list.length} frames as a zip`}</button>
  <p class="soft">GIF, WebP and PNG (as APNG) keep the animation. Choose the format under Compress and convert.</p>
  <ol aria-label="Frames">
    {#each list as f, i}
      <li><button aria-pressed={i === chosen} aria-label="Frame {i + 1}, {time(f)} ms" onclick={() => set({ frame: i })}><canvas {@attach picture(f)}></canvas><span>{i + 1}</span><small>{time(f)} ms</small></button></li>
    {/each}
  </ol>
{:else}
  <p>This image doesn't move. Open an animated GIF, WebP or PNG, or add pictures to make an animation.</p>
  {@render adder()}
{/if}
{#if note}<p role="alert">{note}</p>{/if}

<style>
  p { margin: 0; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 6px; }
  li button { width: 100%; display: grid; justify-items: center; gap: 1px; padding: 4px; border: 1px solid var(--line); background: none; }
  li button[aria-pressed='true'] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  canvas { width: 100%; height: 48px; object-fit: contain; }
  small { color: var(--soft); font-variant-numeric: tabular-nums; }
</style>
