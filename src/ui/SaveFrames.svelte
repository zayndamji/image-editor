<script lang="ts">
  import { frameTimes, sheet } from '../lib/frames';
  import { layout } from '../lib/layout';
  import { timeText } from '../lib/video';
  import { download, editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const info = $derived(item.video!.info), clip = $derived(item.doc.clip), size = $derived(layout(item.doc, item.w, item.h).out), base = $derived(item.name.replace(/\.[^.]+$/, ''));
  let type = $state<'png' | 'jpeg'>('png'), every = $state(1), count = $state(12), columns = $state(4), times = $state(true), busy = $state(''), done = $state(0), note = $state(''), stop: AbortController | null = null;
  const list = $derived(frameTimes(clip, info.duration, { every })), end = $derived(type === 'jpeg' ? 'jpg' : 'png'), most = 2000;
  const stamp = (t: number) => `${timeText(t).replaceAll(':', 'm')}s`;

  async function work(what: string, job: (signal: AbortSignal) => Promise<void>) {
    busy = what;
    done = 0;
    note = '';
    stop = new AbortController();
    const { signal } = stop;
    try { await job(signal); } catch (e) { if (!signal.aborted) note = (e as Error).message; } finally { busy = ''; }
  }
  function give(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    download(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  const one = (open: boolean) => work('Saving…', async () => {
    const { time } = item, name = `${base}-${stamp(time)}`, picture = await (await videoEngine()).videoFrame(item.original, time, item.doc, info, open ? 'image/png' : `image/${type}`);
    if (open) await editor.open([new File([picture], `${name}.png`)], true); else give(picture, `${name}.${end}`);
  });
  const many = () => work('Saving frames…', async (signal) => {
    const { videoFrames } = await videoEngine(), files: { name: string; data: Uint8Array }[] = [], all = list;
    let bytes = 0;
    await videoFrames(item.original, all, item.doc, info, size.w, async (i, canvas) => {
      const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('A picture could not be made.'))), `image/${type}`, 0.92)), data = new Uint8Array(await blob.arrayBuffer());
      if ((bytes += data.length) > 1.5e9) throw new Error('These frames are too large for one zip. Take fewer, or choose JPG.');
      files.push({ name: `${base}-${String(i + 1).padStart(3, '0')}-${stamp(all[i])}.${end}`, data });
      done = (i + 1) / all.length;
    }, signal);
    editor.saveZip(files, `${base}-frames.zip`);
  });
  const contact = () => work('Making the sheet…', async (signal) => {
    const all = frameTimes(clip, info.duration, { count }), label = times ? 26 : 0, s = sheet(count, columns, size.w / size.h, 1600, label), c = document.createElement('canvas'), ctx = c.getContext('2d')!;
    c.width = s.width; c.height = s.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#222222';
    ctx.font = '16px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    await (await videoEngine()).videoFrames(item.original, all, item.doc, info, s.w, (i, picture) => {
      const { x, y } = s.cells[i];
      ctx.drawImage(picture, x, y, s.w, s.h);
      if (label) ctx.fillText(timeText(all[i]), x, y + s.h + label / 2 + 1);
      done = (i + 1) / count;
    }, signal);
    give(await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The sheet is too large. Choose fewer pictures.'))), `image/${type}`, 0.92)), `${base}-sheet.${end}`);
  });
  $effect(() => () => stop?.abort());
  const whole = (e: Event & { currentTarget: HTMLInputElement }, was: number, low: number, high: number) => { const v = Math.round(e.currentTarget.valueAsNumber), next = v >= low && v <= high ? v : was; e.currentTarget.value = String(next); return next; };
</script>

<label class="field">Picture format<select bind:value={type}><option value="png">PNG (exact)</option><option value="jpeg">JPG (smaller)</option></select></label>
<fieldset><legend>One frame</legend>
  <p class="soft">Pause on the moment you want. It is now at {timeText(item.time)}.</p>
  <button class="main" onclick={() => one(false)} disabled={!!busy}>Save this frame</button>
  <button onclick={() => one(true)} disabled={!!busy}>Open as an image</button>
</fieldset>
<fieldset><legend>Many frames</legend>
  <label class="field">Seconds between frames<input type="number" min="0.01" step="any" value={every} onchange={(e) => { const v = e.currentTarget.valueAsNumber; if (v >= 0.01) every = v; else e.currentTarget.value = String(every); }}></label>
  <button onclick={many} disabled={!!busy || list.length > most}>Save {list.length} frames as a zip</button>
  {#if list.length > most}<p>That is too many. Take at most {most}, or trim the video first.</p>{/if}
</fieldset>
<fieldset><legend>Contact sheet</legend>
  <div class="pair">
    <label class="field">Pictures<input type="number" min="1" max="100" value={count} onchange={(e) => (count = whole(e, count, 1, 100))}></label>
    <label class="field">Columns<input type="number" min="1" max="10" value={columns} onchange={(e) => (columns = whole(e, columns, 1, 10))}></label>
  </div>
  <label class="check"><input type="checkbox" bind:checked={times}> Write the time under each</label>
  <button onclick={contact} disabled={!!busy}>Save contact sheet</button>
</fieldset>
{#if busy}<p class="soft">{busy} {Math.round(done * 100)}%</p><progress value={done} aria-label="Progress"></progress><button onclick={() => stop?.abort()}>Stop</button>{/if}
{#if note}<p role="alert">{note}</p>{/if}
<p class="soft">Frames keep your crop and other edits, and leave out what was cut.</p>

<style>
  fieldset { display: grid; gap: 10px; border-top: 1px solid var(--line); padding-top: 14px; } legend { float: left; font-weight: 600; margin: 0; } legend + :global(*) { clear: both; }
  p { margin: 0; } progress { width: 100%; height: 6px; accent-color: var(--accent); }
</style>
