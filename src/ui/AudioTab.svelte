<script lang="ts">
  import { fileSize, formatName, savedText } from '../lib/files';
  import { soundRates, soundSetups, type SoundOp } from '../lib/sound';
  import { rateText, readTime, timeText } from '../lib/video';
  import Shell from './Shell.svelte';
  import Slider from './Slider.svelte';
  import { sounds, type Sound, type SoundTool } from './sounds.svelte';
  import Wave from './Wave.svelte';

  let { choose }: { choose: () => void } = $props();
  const tools: { id: SoundTool; name: string; group: string; words: string[] }[] = [
    { id: 'convert', name: 'Compress and convert', group: 'File', words: ['MP3', 'WAV to MP3', 'M4A to MP3', 'FLAC to MP3', 'Opus', 'Ogg', 'reduce file size', 'bitrate', 'mono', 'quality'] },
    { id: 'details', name: 'Details', group: 'File', words: ['length', 'sample rate', 'channels', 'title', 'artist', 'tags', 'info'] },
    { id: 'cut', name: 'Trim and cut', group: 'Edit', words: ['shorten', 'remove a part', 'silence', 'mute a part', 'crop', 'ringtone', 'split'] },
    { id: 'volume', name: 'Volume', group: 'Edit', words: ['louder', 'quieter', 'normalize', 'boost', 'gain', 'loudness'] },
    { id: 'fade', name: 'Fade in and out', group: 'Edit', words: ['fade in', 'fade out'] },
    { id: 'speed', name: 'Speed', group: 'Edit', words: ['slow down', 'speed up', 'faster', 'slower', 'tempo'] },
    { id: 'reverse', name: 'Reverse', group: 'Edit', words: ['backwards'] },
  ];
  const sound = $derived(sounds.chosen), s = $derived(sounds.settings), setup = $derived(soundSetups.find((p) => p.format === s.format)!);
  const made = $derived(sound?.current ?? null), part = $derived(sound?.selection ?? null);
  const draft = $derived(sound?.draft ?? null);
  const db = $derived(draft?.type === 'volume' ? draft.db : 0), percent = $derived(draft?.type === 'speed' ? draft.percent : 100);
  const fade = $derived(draft?.type === 'fade' ? draft : { in: 0, out: 0 });
  const done = $derived(!!made && !!sound?.state.output && JSON.stringify(sound.state.output) === JSON.stringify(s));
  const usedBy: Record<SoundOp['type'], SoundTool> = { keep: 'cut', remove: 'cut', silence: 'cut', volume: 'volume', level: 'volume', fade: 'fade', speed: 'speed', reverse: 'reverse' };
  const loudest = $derived.by(() => { let most = 0; for (const v of sound?.view?.peaks ?? []) most = Math.max(most, Math.abs(v)); return most; });
  const find = (id: string) => sounds.items.find((i) => i.id === id)!;
  const note = (i: Sound) => (i.error ? 'Failed' : i.working ? `Working… ${Math.round(i.progress * 100)}%` : i.current ? `${fileSize(i.current.blob.size)}, ${savedText(i.size, i.current.blob.size)}` : `${timeText(i.seconds)}${i.changed ? ', edited' : ''}`);
  function edge(name: 'from' | 'to', time: number | null) {
    if (!sound || time === null) return;
    const next = { from: 0, to: sound.seconds, ...part, [name]: Math.min(sound.seconds, Math.max(0, time)) };
    if (next.to - next.from >= 0.01) sound.selection = next;
  }
  const cut = (type: 'keep' | 'remove' | 'silence') => { if (sound && part) sound.apply({ type, ...part }); };
  const whole = $derived(!!part && !!sound && part.from <= 0 && part.to >= sound.seconds);
</script>

<Shell label="Sound" {tools} bind:tool={sounds.tool} used={(id) => !!sound?.state.ops.some((o) => usedBy[o.type] === id)}
  files={sounds.items.map((i) => ({ id: i.id, name: i.name, note: note(i) }))} chosen={sound?.id ?? null}
  onselect={(id) => (sounds.chosen = find(id))} onclose={(id) => sounds.remove(find(id))}
  more="Add sounds" onmore={choose} opening={sounds.opening} footer={sound ? footer : undefined}>
  {#snippet work()}
    {#if sound}{#key sound.id}<Wave {sound} />{/key}
    {:else}
      <div class="empty">
        <h2>Open a sound to start</h2>
        <p>Drop files anywhere or choose them.</p>
        <p><button class="main" onclick={choose}>Choose files</button></p>
        <p class="soft">MP3, M4A, WAV, FLAC, Ogg, Opus or AAC. Everything happens in this browser. Your files are never uploaded.</p>
      </div>
    {/if}
  {/snippet}
  {#snippet options()}
    {#if !sound}<p class="soft">Options appear here once a sound is open.</p>
    {:else if sounds.tool === 'convert'}
      <fieldset class="setups"><legend>Format</legend>
        {#each soundSetups as p}<button aria-pressed={s.format === p.format} onclick={() => sounds.setOutput({ format: p.format, ...(p.kbps && { kbps: p.kbps }) })}>{p.name}</button>{/each}
      </fieldset>
      <p class="soft">{setup.note}</p>
      {#if s.format !== 'wav'}
        <label class="field">Data rate<select value={s.kbps} onchange={(e) => sounds.setOutput({ kbps: Number(e.currentTarget.value) })}>
          {#each soundRates as k}<option value={k}>{k} kbps{k === setup.kbps ? ' (recommended)' : ''}</option>{/each}</select></label>
        <p class="soft">About {fileSize((sound.seconds * s.kbps * 1000) / 8)}. The original is {rateText(sound.info.bitrate)}, {fileSize(sound.size)}.</p>
      {/if}
      <label class="check"><input type="checkbox" checked={s.mono} onchange={(e) => sounds.setOutput({ mono: e.currentTarget.checked })}> Mono (enough for speech)</label>
      <label class="check"><input type="checkbox" checked={s.tags} onchange={(e) => sounds.setOutput({ tags: e.currentTarget.checked })}> Keep title, artist and cover</label>
      {#if sound.working && sound.state.output}<button onclick={() => sound.stop()}>Stop</button>
      {:else}<button class="main" onclick={() => sound.convert(s)} disabled={done || !!sound.draft}>{done ? 'Done' : `Make ${setup.name}`}</button>{/if}
      {#if sound.state.output && !sound.working}<button onclick={() => sound.convert(null)}>Undo conversion</button>{/if}
    {:else if sounds.tool === 'details'}
      <dl>
        <dt>File</dt><dd class="name">{sound.name}</dd>
        {#if sound.info.tags.title}<dt>Title</dt><dd>{sound.info.tags.title}</dd>{/if}
        {#if sound.info.tags.artist}<dt>Artist</dt><dd>{sound.info.tags.artist}</dd>{/if}
        {#if sound.info.tags.album}<dt>Album</dt><dd>{sound.info.tags.album}</dd>{/if}
        <dt>Type</dt><dd>{formatName[sound.format]}</dd>
        <dt>File size</dt><dd>{fileSize(sound.size)}</dd>
        <dt>Length</dt><dd>{timeText(sound.info.seconds)}</dd>
        <dt>Data rate</dt><dd>{rateText(sound.info.bitrate)}</dd>
        <dt>Sample rate</dt><dd>{sound.info.rate / 1000} kHz</dd>
        <dt>Channels</dt><dd>{sound.info.channels === 1 ? 'Mono' : 'Stereo'}</dd>
      </dl>
    {:else if sounds.tool === 'cut'}
      <p>Drag across the sound to select a part.</p>
      <div class="pair">
        {#each [['from', 'Start', part?.from ?? 0], ['to', 'End', part?.to ?? sound.seconds]] as const as [name, label, value]}
          <div class="field"><label class="field">{label}<input type="text" inputmode="decimal" value={timeText(value)} onchange={(e) => { edge(name, readTime(e.currentTarget.value)); e.currentTarget.value = timeText(sound.selection?.[name] ?? value); }}></label>
            <button onclick={() => edge(name, sound.time)}>{label} here</button></div>
        {/each}
      </div>
      <button class="main" onclick={() => cut('keep')} disabled={!part || whole}>Keep only this part</button>
      <button onclick={() => cut('remove')} disabled={!part || whole}>Remove this part</button>
      <button onclick={() => cut('silence')} disabled={!part}>Silence this part</button>
      {#if part}<button onclick={() => (sound.selection = null)}>Select nothing</button><p class="soft">{timeText(part.to - part.from)} selected.</p>{/if}
    {:else if sounds.tool === 'volume'}
      <Slider label="Change volume" value={db} min={-30} max={30} step={0.5} unit="dB" onchange={(v) => sound.try(v ? { type: 'volume', db: v } : null)} />
      {#if db > 0 && loudest >= 0.999}<p>The loudest parts will sound distorted. Lower it, or use the button below.</p>{/if}
      <p class="soft">6 dB more is twice the level.</p>
      <button onclick={() => sound.apply({ type: 'level' })} disabled={!!draft}>As loud as possible, undistorted</button>
    {:else if sounds.tool === 'fade'}
      {#each [['in', 'Fade in'], ['out', 'Fade out']] as const as [key, name]}
        <Slider label={name} value={fade[key]} min={0} max={Math.max(1, Math.min(30, Math.floor(sound.seconds)))} step={0.1} unit="s"
          onchange={(v) => { const next = { type: 'fade' as const, in: fade.in, out: fade.out, [key]: v }; sound.try(next.in || next.out ? next : null); }} />
      {/each}
    {:else if sounds.tool === 'speed'}
      <Slider label="Speed" value={percent} min={50} max={200} step={5} unit="%" onchange={(v) => sound.try(v === 100 ? null : { type: 'speed', percent: v })} />
      <p class="soft">Voices and music keep their pitch. It is now {timeText(sound.seconds)} long.</p>
    {:else}
      <p>Plays the whole sound backwards.</p>
      <button class="main" onclick={() => sound.apply({ type: 'reverse' })}>Reverse</button>
    {/if}
    {#if sound && ['volume', 'fade', 'speed'].includes(sounds.tool)}
      <div class="apply">
        <button class="main wide" onclick={() => sound.apply()} disabled={!draft}>Apply</button>
        {#if draft}<button class="wide" onclick={() => sound.try(null)}>Discard</button>{/if}
      </div>
    {/if}
  {/snippet}
</Shell>
{#snippet footer()}
  {#if sound}
    {#if sound.error}<p role="alert">{sound.error}</p>
    {:else if sound.working}<p class="soft">Working… {Math.round(sound.progress * 100)}%</p><progress value={sound.progress} aria-label="Progress"></progress>
    {:else if made}<p class="result"><b>{fileSize(made.blob.size)}</b> {`${savedText(sound.size, made.blob.size)} `}<br><span class="soft">{made.name}</span></p>
    {:else}<p class="result"><b>{timeText(sound.seconds)}</b> {sound.edited ? 'edited ' : 'original '}<br><span class="soft">{formatName[sound.format]}, {fileSize(sound.size)}</span></p>{/if}
    <div class="row">
      <button onclick={() => sound.undo()} disabled={!sound.canUndo}>Undo</button>
      <button onclick={() => sound.redo()} disabled={!sound.canRedo}>Redo</button>
      <button class="main" onclick={() => sound.save()} disabled={!!sound.draft || !sound.changed || sound.working}>Save</button>
    </div>
    {#if sound.draft}<p class="soft">Apply or discard your changes before saving.</p>{:else if !sound.changed}<p class="soft">Nothing to save yet.</p>{/if}
  {/if}
{/snippet}

<style>
  .setups { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 6px; } .setups legend { grid-column: 1 / -1; } .setups button { padding-inline: 4px; }
  input[type='text'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  .pair > .field { gap: 6px; align-content: start; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
</style>
