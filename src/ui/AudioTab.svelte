<script lang="ts">
  import { fileSize, formatName, savedText } from '../lib/files';
  import { mostSamples, soundRates, soundSetups, type SoundOp } from '../lib/sound';
  import { readTime, rateText, timeText } from '../lib/video';
  import Shell from './Shell.svelte';
  import Slider from './Slider.svelte';
  import SoundCombine from './SoundCombine.svelte';
  import { recorder } from './recorder.svelte';
  import SoundEffects from './SoundEffects.svelte';
  import SoundDetails from './SoundDetails.svelte';
  import SoundRecord from './SoundRecord.svelte';
  import SoundRingtone from './SoundRingtone.svelte';
  import SoundSplit from './SoundSplit.svelte';
  import { sounds, type Sound, type SoundTool } from './sounds.svelte';
  import Wave from './Wave.svelte';

  let { choose }: { choose: () => void } = $props();
  const tools: { id: SoundTool; name: string; group: string; words: string[] }[] = [
    { id: 'convert', name: 'Compress and convert', group: 'File', words: ['MP3', 'WAV to MP3', 'M4A to MP3', 'FLAC to MP3', 'Opus', 'Ogg', 'reduce file size', 'bitrate', 'mono', 'quality'] },
    { id: 'details', name: 'Details and tags', group: 'File', words: ['length', 'sample rate', 'channels', 'title', 'artist', 'album', 'cover art', 'ID3', 'metadata', 'info'] },
    { id: 'ringtone', name: 'Ringtone', group: 'File', words: ['m4r', 'iPhone', 'phone ringtone', '30 seconds'] },
    { id: 'record', name: 'Record', group: 'File', words: ['microphone', 'voice recorder', 'voice memo', 'dictaphone', 'mic'] },
    { id: 'cut', name: 'Trim, cut and paste', group: 'Edit', words: ['shorten', 'remove a part', 'silence', 'mute a part', 'crop', 'copy', 'move a part', 'insert silence', 'add a pause'] },
    { id: 'volume', name: 'Volume', group: 'Edit', words: ['louder', 'quieter', 'normalize', 'boost', 'gain', 'loudness'] },
    { id: 'loudness', name: 'Loudness', group: 'Edit', words: ['LUFS', 'normalize', 'level', 'target level', 'podcast', 'streaming', 'Spotify', 'YouTube', 'broadcast', 'true peak', 'same volume', 'limiter'] },
    { id: 'fade', name: 'Fade in and out', group: 'Edit', words: ['fade in', 'fade out'] },
    { id: 'speed', name: 'Speed', group: 'Edit', words: ['slow down', 'speed up', 'faster', 'slower', 'tempo'] },
    { id: 'pitch', name: 'Pitch', group: 'Edit', words: ['higher', 'lower', 'semitones', 'key', 'transpose', 'chipmunk', 'deeper voice'] },
    { id: 'eq', name: 'Equalizer', group: 'Edit', words: ['EQ', 'bass', 'treble', 'mids', 'tone', 'bass boost', 'muffled', 'bright'] },
    { id: 'compress', name: 'Compressor', group: 'Edit', words: ['dynamic range', 'even out volume', 'punch', 'podcast voice'] },
    { id: 'echo', name: 'Echo', group: 'Edit', words: ['reverb', 'delay', 'hall', 'room'] },
    { id: 'join', name: 'Join', group: 'Combine', words: ['merge', 'concatenate', 'put together', 'combine', 'append', 'crossfade'] },
    { id: 'mix', name: 'Mix', group: 'Combine', words: ['overlay', 'music under voice', 'background music', 'layer', 'voiceover', 'two sounds at once'] },
    { id: 'split', name: 'Split into files', group: 'Combine', words: ['cut into pieces', 'chapters', 'equal parts', 'divide', 'tracks', 'at silences'] },
    { id: 'silence', name: 'Remove silence', group: 'Clean up', words: ['pauses', 'dead air', 'gaps', 'trim silence', 'jump cut'] },
    { id: 'noise', name: 'Reduce noise', group: 'Clean up', words: ['hiss', 'hum', 'fan', 'background noise', 'denoise', 'clean'] },
    { id: 'reverse', name: 'Reverse and repeat', group: 'Edit', words: ['backwards', 'loop', 'repeat'] },
  ];
  const sound = $derived(sounds.chosen), s = $derived(sounds.settings), setup = $derived(soundSetups.find((p) => p.format === s.format)!);
  const made = $derived(sound?.current ?? null), part = $derived(sound?.selection ?? null);
  const draft = $derived(sound?.draft ?? null);
  const db = $derived(draft?.type === 'volume' ? draft.db : 0), percent = $derived(draft?.type === 'speed' ? draft.percent : 100);
  const fade = $derived(draft?.type === 'fade' ? draft : { in: 0, out: 0 });
  const done = $derived(!!made && !!sound?.state.output && JSON.stringify(sound.state.output) === JSON.stringify(s));
  const usedBy: Record<SoundOp['type'], SoundTool> = { keep: 'cut', remove: 'cut', silence: 'cut', paste: 'cut', insert: 'cut', repeat: 'reverse', volume: 'volume', level: 'volume', loudness: 'loudness', fade: 'fade', speed: 'speed', pitch: 'pitch', eq: 'eq', echo: 'echo', compress: 'compress', shorten: 'silence', denoise: 'noise', reverse: 'reverse' };
  const loudest = $derived.by(() => { let most = 0; for (const v of sound?.view?.blocks ?? []) most = Math.max(most, Math.abs(v)); return most; });
  const changed = $derived(sounds.items.filter((i) => i.changed).length);
  const targets = [['Streaming', -14, 'Music and video sites'], ['Podcasts', -16, 'Speech on phones and headphones'], ['Broadcast', -23, 'Radio and television in Europe']] as const;
  let target = $state(-16), cap = $state(-1);
  const level = (to = target, peak = cap) => { target = to; cap = peak; sound?.try({ type: 'loudness', target: to, peak }); };
  const measured = $derived(sound?.view?.measured), inDb = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : 'none');
  let pauseLength = $state(1), times = $state(2);
  /** Longer than this would not fit in memory. */
  const mostSeconds = $derived(mostSamples / ((sound?.info.rate ?? 48_000) * (sound?.info.channels ?? 2)));
  function keys(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey) || typing(e.target) || window.getSelection()?.toString()) return;
    const key = e.key.toLowerCase();
    if ((key === 'c' || key === 'x') && sound?.selection) { e.preventDefault(); void (key === 'c' ? sounds.copy() : sounds.cut()); }
  }
  const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.matches?.('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])');
  function paste(e: ClipboardEvent) {
    if (e.clipboardData?.files.length || typing(e.target) || !sounds.clipboard) return;
    e.preventDefault();
    sounds.paste();
  }
  const find = (id: string) => sounds.items.find((i) => i.id === id)!;
  const note = (i: Sound) => (i.error ? 'Failed' : i.working ? `Working… ${Math.round(i.progress * 100)}%` : i.current ? `${fileSize(i.current.blob.size)}${i.built ? '' : `, ${savedText(i.size, i.current.blob.size)}`}` : `${timeText(i.seconds)}${i.changed ? ', edited' : ''}`);
  function edge(name: 'from' | 'to', time: number | null) {
    if (!sound || time === null) return;
    const next = { from: 0, to: sound.seconds, ...part, [name]: Math.min(sound.seconds, Math.max(0, time)) };
    if (next.to - next.from >= 0.01) sound.selection = next;
  }
  const cut = (type: 'keep' | 'remove' | 'silence') => { if (sound && part) sound.apply({ type, ...part }); };
  const whole = $derived(!!part && !!sound && part.from <= 0 && part.to >= sound.seconds);
</script>

<svelte:window onkeydown={keys} onpaste={paste} />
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
        <p class="start"><button class="main" onclick={choose}>Choose files</button>
          <button onclick={() => (sounds.tool = 'record')}>Record from the microphone</button></p>
        <p class="soft">MP3, M4A, WAV, FLAC, Ogg, Opus or AAC. Everything happens in this browser. Your files are never uploaded.</p>
      </div>
    {/if}
  {/snippet}
  {#snippet options()}
    {#if sounds.tool === 'record'}<SoundRecord />
    {:else if !sound}<p class="soft">Options appear here once a sound is open.</p>
    {:else if sounds.tool === 'convert'}
      <fieldset class="setups"><legend>Format</legend>
        {#each soundSetups as p}<button aria-pressed={s.format === p.format} onclick={() => sounds.setOutput({ format: p.format, ...(p.kbps && { kbps: p.kbps }) })}>{p.name}</button>{/each}
      </fieldset>
      <p class="soft">{setup.note}</p>
      {#if setup.kbps}
        <label class="field">Data rate<select value={s.kbps} onchange={(e) => sounds.setOutput({ kbps: Number(e.currentTarget.value) })}>
          {#each soundRates as k}<option value={k}>{k} kbps{k === setup.kbps ? ' (recommended)' : ''}</option>{/each}</select></label>
        <p class="soft">About {fileSize((sound.seconds * s.kbps * 1000) / 8)}. The original is {rateText(sound.info.bitrate)}, {fileSize(sound.size)}.</p>
      {/if}
      <label class="check"><input type="checkbox" checked={s.mono} onchange={(e) => sounds.setOutput({ mono: e.currentTarget.checked })}> Mono (enough for speech)</label>
      <label class="check"><input type="checkbox" checked={s.tags} onchange={(e) => sounds.setOutput({ tags: e.currentTarget.checked })}> Keep title, artist and cover</label>
      {#if sound.working && sound.state.output}<button onclick={() => sound.stop()}>Stop</button>
      {:else}<button class="main" onclick={() => sound.convert(s)} disabled={done || !!sound.draft}>{done ? 'Done' : `Make ${setup.name}`}</button>{/if}
      {#if sound.state.output && !sound.working}<button onclick={() => sound.convert(null)}>Undo conversion</button>{/if}
      {#if sounds.items.length > 1}<button onclick={() => sounds.convertAll()} disabled={!!sounds.batch || !!sound.draft}>Make all {sounds.items.length} {setup.name}</button>{/if}
    {:else if sounds.tool === 'join'}
      <SoundCombine mode="join" {choose} />
    {:else if sounds.tool === 'mix'}
      <SoundCombine mode="mix" {choose} />
    {:else if sounds.tool === 'split'}
      {#key sound.id}<SoundSplit {sound} />{/key}
    {:else if sounds.tool === 'details'}
      {#key sound.id}<SoundDetails {sound} />{/key}
    {:else if sounds.tool === 'ringtone'}
      {@render span()}
      <SoundRingtone {sound} />
    {:else if sounds.tool === 'cut'}
      <p>Drag across the sound to select a part.</p>
      {@render span()}
      <button class="main" onclick={() => cut('keep')} disabled={!part || whole}>Keep only this part</button>
      <button onclick={() => cut('remove')} disabled={!part || whole}>Remove this part</button>
      <button onclick={() => cut('silence')} disabled={!part}>Silence this part</button>
      {#if part}<button onclick={() => (sound.selection = null)}>Select nothing</button><p class="soft">{timeText(part.to - part.from)} selected.</p>{/if}
      <div class="clip">
        <button onclick={() => sounds.copy()} disabled={!part}>Copy</button>
        <button onclick={() => sounds.cut()} disabled={!part || whole}>Cut</button>
        <button onclick={() => sounds.paste()} disabled={!sounds.clipboard}>Paste</button>
      </div>
      <p class="soft">{sounds.clipboard ? `Copied ${timeText(sounds.clipboard.seconds)}. Paste puts it ${part ? 'in place of the selected part' : 'at the position'}, here or in another sound.` : 'Copy a part to paste it here or into another sound.'}</p>
      <div class="insert">
        <label class="field">Silence in seconds<input type="number" min="0.1" max="600" step="0.1" bind:value={pauseLength}></label>
        <button onclick={() => sound.apply({ type: 'insert', at: part?.from ?? sound.time, seconds: Math.min(600, Math.max(0.1, pauseLength || 1)) })}>Insert silence</button>
      </div>
    {:else if sounds.tool === 'volume'}
      <Slider label="Change volume" value={db} min={-30} max={30} step={0.5} unit="dB" onchange={(v) => sound.try(v ? { type: 'volume', db: v } : null)} />
      {#if db > 0 && loudest >= 0.999}<p>The loudest parts will sound distorted. Lower it, or use the button below.</p>{/if}
      <p class="soft">6 dB more is twice the level.</p>
      <button onclick={() => sound.apply({ type: 'level' })} disabled={!!draft}>As loud as possible, undistorted</button>
    {:else if sounds.tool === 'loudness'}
      <p data-testid="measured" role="status">{#if !measured}Measuring…{:else if measured.lufs === -Infinity}This is silent.{:else}{draft ? 'With this change' : 'Now'}: <b>{inDb(measured.lufs)} LUFS</b>, true peak {inDb(measured.peak)} dB.{/if}</p>
      <fieldset class="targets"><legend>Target level</legend>
        {#each targets as [name, lufs, note]}<button aria-pressed={target === lufs} onclick={() => level(lufs)}><span>{name}<small>{note}</small></span><b>{lufs}</b></button>{/each}
      </fieldset>
      <Slider label="Other level" value={target} min={-30} max={-8} step={0.5} unit="LUFS" onchange={(v) => level(v)} />
      <Slider label="Highest peak" value={cap} min={-6} max={0} step={0.5} unit="dB" onchange={(v) => level(target, v)} />
      <p class="soft">Peaks above this are turned down for a moment, so nothing distorts.</p>
      {#if sounds.items.length > 1}<button onclick={() => sounds.applyAll({ type: 'loudness', target, peak: cap })}>Level all {sounds.items.length} sounds to {target} LUFS</button>{/if}
    {:else if sounds.tool === 'fade'}
      {#each [['in', 'Fade in'], ['out', 'Fade out']] as const as [key, name]}
        <Slider label={name} value={fade[key]} min={0} max={Math.max(1, Math.min(30, Math.floor(sound.seconds)))} step={0.1} unit="s"
          onchange={(v) => { const next = { type: 'fade' as const, in: fade.in, out: fade.out, [key]: v }; sound.try(next.in || next.out ? next : null); }} />
      {/each}
    {:else if sounds.tool === 'speed'}
      <Slider label="Speed" value={percent} min={50} max={200} step={5} unit="%" onchange={(v) => sound.try(v === 100 ? null : { type: 'speed', percent: v })} />
      <p class="soft">Voices and music keep their pitch. It is now {timeText(sound.seconds)} long.</p>
    {:else if sounds.tool === 'pitch' || sounds.tool === 'eq' || sounds.tool === 'echo' || sounds.tool === 'compress' || sounds.tool === 'silence' || sounds.tool === 'noise'}
      {#if sounds.tool === 'noise'}{@render span()}{/if}
      <SoundEffects {sound} tool={sounds.tool} />
    {:else}
      <p>Plays the whole sound backwards.</p>
      <button class="main" onclick={() => sound.apply({ type: 'reverse' })}>Reverse</button>
      <label class="field">Times in all<input type="number" min="2" max="100" bind:value={times}></label>
      <button onclick={() => sound.apply({ type: 'repeat', times: Math.min(100, Math.max(2, Math.round(times || 2))) })} disabled={sound.seconds * Math.min(100, times || 2) > mostSeconds}>Repeat the sound</button>
    {/if}
    {#if sound && ['volume', 'loudness', 'fade', 'speed', 'pitch', 'eq', 'echo', 'compress', 'silence', 'noise'].includes(sounds.tool)}
      <div class="apply">
        <button class="main wide" onclick={() => sound.apply()} disabled={!draft}>Apply</button>
        {#if draft}<button class="wide" onclick={() => sound.try(null)}>Discard</button>{/if}
      </div>
    {/if}
  {/snippet}
</Shell>
{#snippet span()}
  {#if sound}
    <div class="pair">
        {#each [['from', 'Start', part?.from ?? 0], ['to', 'End', part?.to ?? sound.seconds]] as const as [name, label, value]}
          <div class="field"><label class="field">{label}<input type="text" inputmode="decimal" value={timeText(value)} onchange={(e) => { edge(name, readTime(e.currentTarget.value)); e.currentTarget.value = timeText(sound.selection?.[name] ?? value); }}></label>
            <button onclick={() => edge(name, sound.time)}>{label} here</button></div>
        {/each}
      </div>
  {/if}
{/snippet}
{#snippet footer()}
  {#if sound}
    {#if sound.error}<p role="alert">{sound.error}</p>
    {:else if sound.working}<p class="soft">Working… {Math.round(sound.progress * 100)}%</p><progress value={sound.progress} aria-label="Progress"></progress>
    {:else if made}<p class="result"><b>{fileSize(made.blob.size)}</b> {sound.built ? '' : `${savedText(sound.size, made.blob.size)} `}<br><span class="soft">{made.name}</span></p>
    {:else}<p class="result"><b>{timeText(sound.seconds)}</b> {sound.edited ? 'edited ' : sound.built ? 'new ' : 'original '}<br><span class="soft">{formatName[sound.format]}{sound.built ? '' : `, ${fileSize(sound.size)}`}</span></p>{/if}
    <div class="row">
      <button onclick={() => sound.undo()} disabled={!sound.canUndo}>Undo</button>
      <button onclick={() => sound.redo()} disabled={!sound.canRedo}>Redo</button>
      <button class="main" onclick={() => sound.save()} disabled={!!sound.draft || !sound.changed || sound.working}>Save</button>
    </div>
    {#if sound.draft}<p class="soft">Apply or discard your changes before saving.</p>{:else if !sound.changed}<p class="soft">Nothing to save yet.</p>{/if}
    {#if sounds.items.length > 1 && (sounds.batch || changed)}
      {#if sounds.batch}<div class="row stop"><p class="soft" role="status">Working on {sounds.batch.at} of {sounds.batch.of}…</p><button onclick={() => sounds.stopAll()}>Stop</button></div>
      {:else}<button class="all" onclick={() => sounds.saveAll()} disabled={!!sound.draft}>Save all {changed} as zip</button>{/if}
    {/if}
  {/if}
{/snippet}

<style>
  .start { display: flex; flex-wrap: wrap; gap: 8px; }
  .clip { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; border-top: 1px solid var(--line); padding-top: 14px; }
  .insert { display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: end; }
  input[type='number'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  .targets { display: grid; } .targets legend + button { border-top-width: 1px; }
  .targets button { display: flex; justify-content: space-between; align-items: center; gap: 12px; text-align: left; border-width: 0 0 1px; border-radius: 0; background: none; padding: 6px 8px; }
  .targets button[aria-pressed='true'] { box-shadow: inset 3px 0 0 var(--accent); background: var(--hover); }
  .targets small { display: block; color: var(--soft); } .targets b { font-variant-numeric: tabular-nums; }
  .setups { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; } .setups legend { grid-column: 1 / -1; } .setups button { padding-inline: 4px; }
  input[type='text'] { border: 1px solid var(--line); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  :global(.pair) > .field { gap: 6px; align-content: start; }
</style>
