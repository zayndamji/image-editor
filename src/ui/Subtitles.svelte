<script lang="ts">
  import { cutCues, noSubtitles, readSubtitles, shiftCues, writeSubtitles, type Cue, type SubtitleStyle, type Subtitles } from '../lib/subtitles';
  import { decodeText } from '../lib/text';
  import { readTime, timeText } from '../lib/video';
  import ColorField from './ColorField.svelte';
  import { player } from './player.svelte';
  import Slider from './Slider.svelte';
  import { download, editor, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const duration = $derived(item.video!.info.duration), doc = $derived(editor.view(item)), subs = $derived(doc.subtitles), cues = $derived(subs.cues);
  let note = $state(''), by = $state('0');
  const base = $derived(item.name.replace(/\.[^.]+$/, ''));
  // Subtitles belong to one video, so other open videos keep theirs.
  const set = (label: string, change: (s: Subtitles) => Partial<Subtitles>) => editor.edit(`subtitles-${label}`, (d, i) => (i === item ? { ...d, subtitles: { ...d.subtitles, ...change(d.subtitles) } } : d));
  const edit = (id: number, change: Partial<Cue>) => set(`${id}-${Object.keys(change)}`, (s) => ({ cues: s.cues.map((c) => (c.id === id ? { ...c, ...change } : c)) }));
  const style = (change: Partial<SubtitleStyle>) => set(`${Object.keys(change)}`, (s) => ({ style: { ...s.style, ...change } }));
  const inOrder = (list: Cue[]) => [...list].sort((a, b) => a.from - b.from);

  async function open(file: File | undefined) {
    if (!file) return;
    const found = file.size > 5e6 ? [] : readSubtitles(decodeText(new Uint8Array(await file.arrayBuffer()))?.text ?? '');
    note = found.length ? '' : `No subtitles were found in ${file.name}. Open an SRT or VTT file.`;
    if (found.length) set(`open-${Date.now()}`, () => ({ cues: found }));
  }
  function add() {
    const from = Math.min(item.time, duration - 0.2), next = cues.find((c) => c.from > from + 0.2), id = Math.max(0, ...cues.map((c) => c.id)) + 1;
    set(`add-${id}`, (s) => ({ cues: inOrder([...s.cues, { id, from, to: Math.min(duration, next?.from ?? Infinity, from + 2), text: '' }]) }));
    requestAnimationFrame(() => {
      const box = document.getElementById(`subtitle-${id}`);
      box?.focus({ preventScroll: true });
      box?.scrollIntoView({ block: 'center' });
    });
  }
  /** Moves one end. The other end gives way when it would come first. */
  function retime(c: Cue, edge: 'from' | 'to', time: number | null) {
    if (time === null) return;
    const at = Math.min(duration, Math.max(0, time)), length = c.to - c.from;
    const next = edge === 'from' ? { from: Math.min(at, duration - 0.1), to: at < c.to - 0.05 ? c.to : Math.min(duration, at + length) } : { from: at > c.from + 0.05 ? c.from : Math.max(0, at - length), to: Math.max(0.1, at) };
    set(`${c.id}-time`, (s) => ({ cues: inOrder(s.cues.map((o) => (o.id === c.id ? { ...o, ...next } : o))) }));
    player.seek(next.from);
  }
  function move() {
    const seconds = Number(by.replace(',', '.'));
    if (!Number.isFinite(seconds) || !seconds) return;
    set(`move-${Date.now()}`, (s) => ({ cues: shiftCues(s.cues, seconds) }));
    by = '0';
  }
  function save(kind: 'srt' | 'vtt') {
    const url = URL.createObjectURL(new Blob([writeSubtitles(cutCues(cues, doc.clip, duration), kind)], { type: 'text/plain' }));
    download(url, `${base}.${kind}`);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
</script>

<div class="pair">
  <button onclick={add} disabled={item.blank}>Add a subtitle</button>
  <label class="file">Open a file<input type="file" accept=".srt,.vtt,text/vtt" disabled={item.blank} onchange={(e) => { void open(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }}></label>
</div>
{#if note}<p role="alert">{note}</p>{/if}
{#if !cues.length}<p class="soft">Write subtitles here, or open an SRT or VTT file. {item.blank ? 'Both work once a video is open.' : 'A new one starts where the video is now.'}</p>
{:else}
  <label class="check"><input type="checkbox" checked={subs.burn} onchange={(e) => { const burn = e.currentTarget.checked; set('burn', () => ({ burn })); }}> Draw them into the video</label>
  {#if subs.burn}<details><summary>How they look</summary><div class="look">
    <Slider label="Size" normal={noSubtitles.style.size} value={subs.style.size} min={2} max={15} step={0.5} unit="%" onchange={(size) => style({ size })} />
    <ColorField label="Color" value={subs.style.color} onchange={(color) => style({ color })} />
    <div class="pair">
      <label class="field">Behind them<select value={subs.style.background} onchange={(e) => style({ background: e.currentTarget.value as SubtitleStyle['background'] })}><option value="outline">Outline</option><option value="box">Dark box</option></select></label>
      <label class="field">Place<select value={subs.style.place} onchange={(e) => style({ place: e.currentTarget.value as SubtitleStyle['place'] })}><option value="bottom">Bottom</option><option value="top">Top</option></select></label>
    </div>
  </div></details>{/if}
  <div class="move"><label class="field">Move all by<input type="text" inputmode="text" bind:value={by} aria-describedby="move-note"></label><button onclick={move}>Move</button></div>
  <p class="soft" id="move-note">In seconds. Use a minus to show them earlier.</p>
  <div class="pair"><button onclick={() => save('srt')}>Save as SRT</button><button onclick={() => save('vtt')}>Save as VTT</button></div>
  <p class="soft">The file follows this video's cuts and speed.</p>
  <ol>
    {#each cues as c, i (c.id)}
      <li class={{ now: item.time >= c.from && item.time < c.to }}>
        <div class="times">
          <input type="text" inputmode="decimal" aria-label="Subtitle {i + 1} from" value={timeText(c.from)} onchange={(e) => { retime(c, 'from', readTime(e.currentTarget.value)); e.currentTarget.value = timeText(cues.find((o) => o.id === c.id)!.from); }}>
          <input type="text" inputmode="decimal" aria-label="Subtitle {i + 1} until" value={timeText(c.to)} onchange={(e) => { retime(c, 'to', readTime(e.currentTarget.value)); e.currentTarget.value = timeText(cues.find((o) => o.id === c.id)!.to); }}>
          <button onclick={() => player.seek(c.from)} aria-label="Go to subtitle {i + 1}" title="Show this moment">Go</button>
          <button onclick={() => set('remove', (s) => ({ cues: s.cues.filter((o) => o.id !== c.id) }))} aria-label="Remove subtitle {i + 1}" title="Remove">×</button>
        </div>
        <textarea id="subtitle-{c.id}" rows="2" aria-label="Text of subtitle {i + 1}" value={c.text} oninput={(e) => edit(c.id, { text: e.currentTarget.value })}></textarea>
      </li>
    {/each}
  </ol>
{/if}

<style>
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  li { display: grid; gap: 6px; padding: 10px 0 10px 8px; border-bottom: 1px solid var(--line); border-left: 3px solid transparent; content-visibility: auto; contain-intrinsic-size: auto 108px; } .now { border-left-color: var(--accent); }
  .times { display: grid; grid-template-columns: 1fr 1fr auto auto; gap: 6px; } .times input { padding: 4px 8px; } .times button { padding: 2px 9px; }
  textarea { resize: vertical; }
  .move { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: end; }
  summary { cursor: pointer; } .look { display: grid; gap: 14px; padding-top: 12px; }
  p { margin: 0; }
</style>
