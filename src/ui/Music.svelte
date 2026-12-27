<script lang="ts">
  import { SoundFile, type Music } from '../lib/doc';
  import { resultSeconds } from '../lib/playlist';
  import { readTime, timeText } from '../lib/video';
  import Slider from './Slider.svelte';
  import { editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const doc = $derived(editor.view(item)), info = $derived(item.video!.info), list = $derived(doc.music), total = $derived(resultSeconds(doc.clip, info.duration));
  let note = $state(''), busy = $state(false);
  const set = (label: string, change: (m: Music[]) => Music[]) => editor.edit(`music-${label}`, (d, i) => (i === item ? { ...d, music: change(d.music) } : d));
  const edit = (id: number, change: Partial<Music>) => set(`${id}-${Object.keys(change)}`, (m) => m.map((o) => (o.id === id ? { ...o, ...change } : o)));
  async function add(files: File[]) {
    busy = true;
    note = '';
    for (const file of files) {
      try {
        const seconds = await (await videoEngine()).soundLength(file), id = Date.now() + Math.random();
        set(`add-${id}`, (m) => [...m, { id, sound: new SoundFile(crypto.randomUUID(), file.name, seconds, file), at: 0, volume: 0, fadeIn: 0, fadeOut: seconds > total ? Math.min(2, total / 4) : 0, loop: false }]);
      } catch (e) { note = `${file.name} could not be added. ${(e as Error).message}`; }
    }
    busy = false;
  }
</script>

<label class="file">{busy ? 'Opening…' : 'Add a sound'}<input type="file" accept="audio/*,video/*,.mp3,.m4a,.wav,.flac,.ogg,.opus" multiple disabled={busy} onchange={(e) => { void add([...e.currentTarget.files!]); e.currentTarget.value = ''; }}></label>
{#if note}<p role="alert">{note}</p>{/if}
{#each list as m, i (m.id)}
  <fieldset>
    <legend>{m.sound.name}<small>{timeText(m.sound.seconds)}</small></legend>
    <label class="field">Starts at<input type="text" inputmode="decimal" value={timeText(m.at)} onchange={(e) => { const t = readTime(e.currentTarget.value); if (t !== null) edit(m.id, { at: item.blank ? t : Math.min(t, Math.max(0, total - 0.1)) }); e.currentTarget.value = timeText(editor.view(item).music.find((o) => o.id === m.id)!.at); }}></label>
    <Slider label={i ? `Volume of sound ${i + 1}` : 'Volume'} normal={0} value={m.volume} min={-40} max={12} step={0.5} unit="dB" onchange={(volume) => edit(m.id, { volume })} />
    <Slider label={i ? `Fade in of sound ${i + 1}` : 'Fade in'} normal={0} value={m.fadeIn} min={0} max={10} step={0.1} unit="s" onchange={(fadeIn) => edit(m.id, { fadeIn })} />
    <Slider label={i ? `Fade out of sound ${i + 1}` : 'Fade out'} normal={0} value={m.fadeOut} min={0} max={10} step={0.1} unit="s" onchange={(fadeOut) => edit(m.id, { fadeOut })} />
    {#if item.blank || m.sound.seconds < total - m.at || m.loop}<label class="check"><input type="checkbox" checked={m.loop} onchange={(e) => edit(m.id, { loop: e.currentTarget.checked })}> Repeat until the end</label>{/if}
    <button onclick={() => set('remove', (all) => all.filter((o) => o.id !== m.id))}>Remove this sound</button>
  </fieldset>
{:else}<p class="soft">Put music or a voice recording under the video. Times are those of the finished video, and it stops when the video ends.</p>{/each}
{#if list.length && info.sound}
  <fieldset>
    <legend>The video's own sound</legend>
    <label class="check"><input type="checkbox" checked={doc.clip.mute} onchange={(e) => { const mute = e.currentTarget.checked; editor.edit('clip-mute', (d, i) => (i === item ? { ...d, clip: { ...d.clip, mute } } : d)); }}> Remove the video's own sound</label>
    {#if !doc.clip.mute}<Slider label="Its volume" normal={0} value={doc.clip.volume} min={-30} max={20} step={0.5} unit="dB" onchange={(volume) => editor.edit('clip-volume', (d, i) => (i === item ? { ...d, clip: { ...d.clip, volume } } : d))} />{/if}
  </fieldset>
{/if}
{#if list.length}<p class="soft">Play the video to hear them together. A GIF has no sound.</p>{/if}

<style>
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  fieldset { display: grid; gap: 12px; padding-top: 14px; border-top: 1px solid var(--line); } legend { font-weight: 600; float: left; overflow-wrap: anywhere; margin: 0; } legend + :global(*) { clear: both; }
  small { color: var(--soft); font-weight: 400; margin-left: 8px; font-size: inherit; font-variant-numeric: tabular-nums; }
  p { margin: 0; }
</style>
