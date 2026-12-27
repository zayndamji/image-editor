<script lang="ts">
  import { encode } from '../engine/pool';
  import { defaultDoc, defaultSettings, SoundFile } from '../lib/doc';
  import { slideshowSeconds, type SlideOptions } from '../lib/slides';
  import { timeText } from '../lib/video';
  import Slider from './Slider.svelte';
  import { editor, videoEngine } from './store.svelte';

  const sizes = [['1920x1080', 'Wide, 1920 × 1080'], ['1080x1920', 'Tall, 1080 × 1920'], ['1080x1080', 'Square, 1080 × 1080'], ['3840x2160', 'Wide 4K, 3840 × 2160']];
  let skip = $state<string[]>([]), size = $state(sizes[0][0]), o = $state<Omit<SlideOptions, 'w' | 'h'>>({ seconds: 4, fade: 1, turn: 'cross', zoom: false, back: 'blur' });
  let music = $state.raw<SoundFile | null>(null), volume = $state(0), busy = $state(false), progress = $state(0), note = $state(''), stop: AbortController | null = null;
  const chosen = $derived(editor.items.filter((i) => !skip.includes(i.id))), options = $derived.by<SlideOptions>(() => { const [w, h] = size.split('x').map(Number); return { ...o, w, h }; });
  const total = $derived(chosen.length ? slideshowSeconds(chosen.length, options) : 0);
  function earlier(at: number) {
    const list = [...editor.items];
    [list[at - 1], list[at]] = [list[at], list[at - 1]];
    editor.items = list;
  }
  async function add(file: File | undefined) {
    if (!file) return;
    note = '';
    try { music = new SoundFile(crypto.randomUUID(), file.name, await (await videoEngine()).soundLength(file), file); } catch (e) { note = `${file.name} could not be added. ${(e as Error).message}`; }
  }
  async function run() {
    busy = true;
    note = '';
    progress = 0;
    stop = new AbortController();
    const { signal } = stop, list = chosen, how = options;
    try {
      const pictures: Blob[] = [], most = Math.max(how.w, how.h) * 2;
      for (const [n, i] of list.entries()) {
        // Each with its own edits, and no larger than the video can show.
        const doc = i.doc === defaultDoc && Math.max(i.w, i.h) > most ? { ...i.doc, resize: { mode: 'longest' as const, value: most } } : i.doc;
        pictures.push((await encode(`slide-${i.id}`, { from: i, to: 'jpeg', doc, settings: { ...defaultSettings, format: 'jpeg', quality: 94, neverLarger: false }, limit: null }, false)).blob);
        signal.throwIfAborted();
        progress = (0.3 * (n + 1)) / list.length;
      }
      const layer = { at: 0, volume, fadeIn: 0, fadeOut: Math.min(2, total / 4), loop: true };
      const { blob, to } = await (await videoEngine()).makeSlides(pictures, how, music && { file: music.file, seconds: music.seconds, layer }, (n) => { progress = 0.3 + 0.7 * n; }, signal);
      const [item] = await editor.open([new File([blob], `slideshow.${to}`)], true);
      if (item) item.fresh = true;
    } catch (e) { if (!signal.aborted) note = (e as Error).message; } finally { busy = false; }
  }
  $effect(() => () => stop?.abort());
</script>

<fieldset class="list">
  <legend>Images, in order</legend>
  {#each editor.items as i, n (i.id)}
    <div class="line">
      <label><input type="checkbox" checked={!skip.includes(i.id)} disabled={busy} onchange={(e) => { skip = e.currentTarget.checked ? skip.filter((s) => s !== i.id) : [...skip, i.id]; }}><img src={i.thumb} alt=""><span>{i.name}</span></label>
      {#if n}<button onclick={() => earlier(n)} disabled={busy} aria-label="Move {i.name} earlier" title="Move earlier">Up</button>{/if}
    </div>
  {/each}
</fieldset>
<Slider label="Time per image" normal={4} value={o.seconds} min={0.5} max={20} step={0.5} unit="s" onchange={(seconds) => (o.seconds = seconds)} />
<label class="field">Between images<select bind:value={o.turn}><option value="cross">Blend into each other</option><option value="black">Fade through black</option><option value="none">Cut straight over</option></select></label>
{#if o.turn !== 'none'}<Slider label="Fade length" normal={1} value={o.fade} min={0.1} max={5} step={0.1} unit="s" onchange={(fade) => (o.fade = fade)} />{/if}
<label class="check"><input type="checkbox" bind:checked={o.zoom}> Move slowly into each image</label>
<label class="field">Size<select bind:value={size}>{#each sizes as [value, name]}<option {value}>{name}</option>{/each}</select></label>
<label class="field">Around images of another shape<select bind:value={o.back}><option value="blur">A blurred copy</option><option value="black">Black</option><option value="white">White</option><option value="fill">Nothing, cut the edges off</option></select></label>
{#if music}
  <p class="music"><span>{music.name}</span> <button onclick={() => (music = null)}>Remove</button></p>
  <Slider label="Music volume" normal={0} value={volume} min={-40} max={12} step={0.5} unit="dB" onchange={(v) => (volume = v)} />
  <p class="soft">It repeats if it is shorter, and fades out at the end.</p>
{:else}<label class="file">Add music<input type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.opus" onchange={(e) => { void add(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }}></label>{/if}
{#if busy}
  <p class="soft">Making the video… {Math.round(progress * 100)}%</p>
  <progress value={progress} aria-label="Progress"></progress>
  <button onclick={() => stop?.abort()}>Stop</button>
{:else}<button class="main" onclick={run} disabled={!chosen.length}>Make a video of {chosen.length} {chosen.length === 1 ? 'image' : 'images'}</button>{/if}
<p class="soft">{chosen.length ? `${timeText(total)} long. ` : ''}Each image keeps its own edits. The video opens in the Video tab.</p>
{#if note}<p role="alert">{note}</p>{/if}

<style>
  .list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .line { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 36px; } .line button { padding: 2px 8px; }
  .line label { display: flex; align-items: center; gap: 8px; min-width: 0; } .line span, .music span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  img { width: 28px; height: 28px; object-fit: contain; } .music { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  p { margin: 0; } progress { width: 100%; height: 6px; accent-color: var(--accent); }
</style>
