<script lang="ts">
  import { fileSize, formatName, savedText } from '../lib/files';
  import { fixedSize, mostSamples, outputBytes, soundRates, soundSetups, type SoundOp, type SoundSettings } from '../lib/sound';
  import { readTime, rateText, timeText } from '../lib/video';
  import { soundTools } from './catalog';
  import { goTo } from './go-to';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Bar from './Bar.svelte';
  import Start from './Start.svelte';
  import Shell from './Shell.svelte';
  import Slider from './Slider.svelte';
  import SoundCombine from './SoundCombine.svelte';
  import { recorder } from './recorder.svelte';
  import SoundEffects from './SoundEffects.svelte';
  import SoundDetails from './SoundDetails.svelte';
  import SoundLong from './SoundLong.svelte';
  import SoundRecord from './SoundRecord.svelte';
  import SoundRingtone from './SoundRingtone.svelte';
  import SoundSplit from './SoundSplit.svelte';
  import { sounds, type Sound, type SoundTool } from './sounds.svelte';
  import Wave from './Wave.svelte';

  const jobs = [{ name: 'Turn a sound into MP3', tool: 'convert', plan: () => sound.choose({ convert: true, format: 'mp3' }) }, { name: 'Trim or cut', tool: 'cut' }, { name: 'Join sounds', tool: 'join' }, { name: 'Make it louder or even', tool: 'loudness' }, { name: 'Remove background noise', tool: 'noise' }, { name: 'Make a ringtone', tool: 'ringtone' }];
  let { choose }: { choose: () => void } = $props();
  // The options are those of the sound on screen, or of what stands in for one until it is open.
  const sound = $derived(sounds.subject), empty = $derived(sound.blank), s = $derived(sound.asks), setup = $derived(soundSetups.find((p) => p.format === sound.saves)!);
  // With only the start on screen nothing else reads these, and they would hold on to the closed sound.
  $effect(() => { void sound; void made; });
  const made = $derived(sound.current), part = $derived(sound.selection);
  const draft = $derived(sound.draft), trying = $derived(!!draft && !sound.nothingToCut);
  const db = $derived(draft?.type === 'volume' ? draft.db : 0), percent = $derived(draft?.type === 'speed' ? draft.percent : 100);
  const fade = $derived(draft?.type === 'fade' ? draft : { in: 0, out: 0 });
  const done = $derived(!!made && !!sound.state.output && JSON.stringify(sound.state.output) === JSON.stringify(sound.settings));
  const expected = $derived(outputBytes({ ...s, format: sound.saves }, sound.seconds, sound.info.rate, sound.info.channels));
  const larger = $derived(!empty && !sound.built && expected > sound.size * 1.02);
  const usedBy: Record<SoundOp['type'], SoundTool> = { keep: 'cut', remove: 'cut', silence: 'cut', paste: 'cut', insert: 'cut', repeat: 'reverse', volume: 'volume', level: 'volume', loudness: 'loudness', fade: 'fade', speed: 'speed', pitch: 'pitch', eq: 'eq', echo: 'echo', compress: 'compress', shorten: 'silence', denoise: 'noise', reverse: 'reverse' };
  const loudest = $derived.by(() => { let most = 0; for (const v of sound.view?.blocks ?? []) most = Math.max(most, Math.abs(v)); return most; });
  const changed = $derived(sounds.items.filter((i) => i.changed || i.draft).length);
  const targets = [['Streaming', -14, 'Music and video sites'], ['Podcasts', -16, 'Speech on phones and headphones'], ['Broadcast', -23, 'Radio and television in Europe']] as const;
  const target = $derived(sounds.loud.target), cap = $derived(sounds.loud.peak);
  const level = (to = target, peak = cap) => { sounds.loud = { target: to, peak }; sound.try({ type: 'loudness', target: to, peak }); };
  const measured = $derived(sound.view?.measured), inDb = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : 'none');
  const kindName = (f: SoundSettings['format']) => soundSetups.find((p) => p.format === f)!.name;
  /** Longer than this would not fit in memory. */
  const mostSeconds = $derived(mostSamples / (sound.info.rate * sound.info.channels));
  /** On the sound on screen, as in other editors. */
  function keys(e: KeyboardEvent) {
    const on = sounds.chosen;
    if (!on || sounds.long.length || typing(e.target) || document.querySelector('dialog[open]')) return;
    const command = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), part = on.selection;
    if (command && key === 'a') on.selection = { from: 0, to: on.seconds };
    else if (command && (key === 'c' || key === 'x') && part && !window.getSelection()?.toString()) void (key === 'c' ? sounds.copy() : sounds.cut());
    else if (!command && key === 'escape' && part) on.selection = null;
    else if (!command && (key === 'delete' || key === 'backspace') && part) { if (!whole) cut('remove'); }
    else return;
    e.preventDefault();
  }
  const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.matches?.('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])');
  function paste(e: ClipboardEvent) {
    if (typing(e.target) || !sounds.pastes(e.clipboardData)) return;
    e.preventDefault();
    sounds.paste();
  }
  const find = (id: string) => sounds.items.find((i) => i.id === id)!;
  const note = (i: Sound) => (i.error ? 'Failed' : i.working ? `Working… ${Math.round(i.progress * 100)}%` : i.current ? `${fileSize(i.current.blob.size)}${i.built ? '' : `, ${savedText(i.size, i.current.blob.size)}`}` : `${timeText(i.seconds)}${i.edited || (i === sound && trying) ? ', edited' : ''}`);
  function edge(name: 'from' | 'to', time: number | null) {
    if (empty || time === null) return;
    const next = { from: 0, to: sound.seconds, ...part, [name]: Math.min(sound.seconds, Math.max(0, time)) };
    if (next.to - next.from >= 0.01) sound.selection = next;
  }
  const cut = (type: 'keep' | 'remove' | 'silence') => { if (part) sound.apply({ type, ...part }); };
  const whole = $derived(!!part && part.from <= 0 && part.to >= sound.seconds);
  const close = (i: Sound) => { if (!i.unsaved || confirm(`Close ${i.name} without saving?`)) sounds.remove(i); };
</script>

<svelte:window onkeydown={keys} onpaste={paste} />
<Shell waiting={sounds.chosen || sounds.long.length || sounds.tool === 'record' ? undefined : 'Open a sound'} label="Sound" tools={soundTools} bind:tool={sounds.tool} used={(id) => (id === 'shrink' ? !!s.smaller : id === 'convert' ? !!s.convert : (trying && usedBy[draft!.type] === id) || !!sounds.chosen?.state.ops.some((o) => usedBy[o.type] === id))}
  files={sounds.items.map((i) => ({ id: i.id, name: i.name, note: note(i) }))} chosen={sounds.chosen?.id ?? null}
  onselect={(id) => (sounds.chosen = find(id))} onclose={(id) => close(find(id))}
  more="Add sounds" onmore={choose} bar={sounds.chosen && !sounds.long.length ? bar : undefined}>
  {#snippet work()}
    {#if sounds.long.length}{#key sounds.long[0]}<SoundLong long={sounds.long[0]} />{/key}
    {:else if sounds.chosen}{#key sounds.chosen.id}<Wave sound={sounds.chosen} />{/key}
    {:else}
      <Start title="Open a sound to start" lead="Drop files anywhere, paste one, or choose them. You can open many at once." kinds="MP3, M4A, WAV, FLAC, Ogg, Opus or AAC." {choose} {jobs}>
        <button class="main" onclick={choose}>Choose files</button>
        <button onclick={() => goTo('audio', 'record')}>Record from the microphone</button>
      </Start>
    {/if}
  {/snippet}
  {#snippet action()}{#if sounds.tool === 'shrink' && s.smaller}<button onclick={() => sound.choose({ smaller: false })}>Reset</button>{:else if sounds.tool === 'convert' && s.convert}<button onclick={() => sound.choose({ convert: false })}>Reset</button>{:else if draft}<button onclick={() => sound.try(null)}>Reset</button>{/if}{/snippet}
  {#snippet options()}
    {#if sounds.long.length}<p class="soft">Save or close the long sound first.</p>
    {:else if sounds.tool === 'record'}<SoundRecord />
    {:else if sounds.tool === 'shrink'}
      {#if !empty && fixedSize(sound.saves)}
        <p>{kindName(sound.saves)} files have no quality to lower. Convert the sound to MP3, M4A or Opus to make it much smaller.</p>
        <button onclick={() => sound.choose({ smaller: true, convert: true, format: 'opus' })}>Convert to Opus too</button>
      {:else}
        <fieldset class="keep"><legend>File size</legend>
          <label><input type="radio" name="size" checked={!s.smaller} onchange={() => sound.choose({ smaller: false })}> Leave as it is</label>
          <label><input type="radio" name="size" checked={!!s.smaller} onchange={() => sound.choose({ smaller: true })}> Smaller</label>
        </fieldset>
        {#if !s.smaller}<p class="soft">Your edits are saved in high quality.</p>
        {:else}
          <label class="field">Data rate<select value={s.kbps} onchange={(e) => sounds.setOutput({ kbps: Number(e.currentTarget.value) })}>
            {#each soundRates as k}<option value={k}>{k} kbps{k === setup.kbps ? ' (recommended)' : ''}</option>{/each}</select></label>
          {#if !empty}<p class="soft">About {fileSize(expected)}. The original is {rateText(sound.info.bitrate)}, {fileSize(sound.size)}.</p>{/if}
          {#if larger}<p role="status">The result will be larger than the original.</p>{/if}
          <label class="check"><input type="checkbox" checked={s.mono} onchange={(e) => sounds.setOutput({ mono: e.currentTarget.checked })}> Mono (enough for speech)</label>
          {#if !empty}<p class="soft">The format stays {kindName(sound.saves)}.{sound.saves === 'opus' ? '' : ' Opus sounds better at the same size.'}</p>{/if}
          {@render row('shrink')}
        {/if}
      {/if}
    {:else if sounds.tool === 'convert'}
      <fieldset class="setups"><legend>Format</legend>
        {#each soundSetups as p}<button aria-pressed={!!s.convert && s.format === p.format} onclick={() => sound.choose({ convert: true, format: p.format })}>{p.name}</button>{/each}
      </fieldset>
      {#if !s.convert}<p class="soft">{empty ? 'It keeps its format until you choose one.' : `It stays ${kindName(sound.kind)} until you choose another.`}</p>
      {:else}
        <p class="soft">{setup.note}</p>
        <label class="check"><input type="checkbox" checked={s.tags} onchange={(e) => sounds.setOutput({ tags: e.currentTarget.checked })}> Keep title, artist and cover</label>
        {#if !fixedSize(s.format)}<p class="soft">{s.smaller ? 'Compress is on too, and sets the data rate.' : 'Quality stays high. For a small file, use Compress too.'}</p>{/if}
        {@render row('convert')}
      {/if}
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
        <label class="field">Silence in seconds<input type="number" min="0.1" max="600" step="0.1" bind:value={sounds.insert}></label>
        <button onclick={() => sound.apply({ type: 'insert', at: part?.from ?? sound.time, seconds: Math.min(600, Math.max(0.1, sounds.insert || 1)) })} disabled={empty}>Insert silence</button>
      </div>
    {:else if sounds.tool === 'volume'}
      <Slider label="Change volume" value={db} min={-30} max={30} step={0.5} unit="dB" onchange={(v) => sound.try(v ? { type: 'volume', db: v } : null)} />
      {#if db > 0 && loudest >= 0.999}<p>The loudest parts will sound distorted. Lower it, or use the button below.</p>{/if}
      <p class="soft">6 dB more is twice the level.</p>
      <button onclick={() => sound.apply({ type: 'level' })} disabled={empty}>As loud as possible, undistorted</button>
    {:else if sounds.tool === 'loudness'}
      {#if !empty}<p data-testid="measured" role="status">{#if !measured}Measuring…{:else if measured.lufs === -Infinity}This is silent.{:else}{draft ? 'With this change' : 'Now'}: <b>{inDb(measured.lufs)} LUFS</b>, true peak {inDb(measured.peak)} dB.{/if}</p>{/if}
      <fieldset class="targets"><legend>Target level</legend>
        {#each targets as [name, lufs, note]}<button aria-pressed={target === lufs} onclick={() => level(lufs)}><span>{name}<small>{note}</small></span><b>{lufs}</b></button>{/each}
      </fieldset>
      <Slider label="Other level" value={target} min={-30} max={-8} step={0.5} unit="LUFS" onchange={(v) => level(v)} />
      <Slider label="Highest peak" value={cap} min={-6} max={0} step={0.5} unit="dB" onchange={(v) => level(target, v)} />
      <p class="soft">Peaks above this are turned down for a moment, so nothing distorts.</p>
      {#if sounds.items.length > 1}<button onclick={() => sounds.applyAll({ type: 'loudness', target, peak: cap })}>Level all {sounds.items.length} sounds to {target} LUFS</button>{/if}
    {:else if sounds.tool === 'fade'}
      {#each [['in', 'Fade in'], ['out', 'Fade out']] as const as [key, name]}
        <Slider label={name} value={fade[key]} min={0} max={empty ? 30 : Math.max(1, Math.min(30, Math.floor(sound.seconds)))} step={0.1} unit="s"
          onchange={(v) => { const next = { type: 'fade' as const, in: fade.in, out: fade.out, [key]: v }; sound.try(next.in || next.out ? next : null); }} />
      {/each}
    {:else if sounds.tool === 'speed'}
      <Slider label="Speed" value={percent} min={50} max={200} step={5} unit="%" onchange={(v) => sound.try(v === 100 ? null : { type: 'speed', percent: v })} />
      <p class="soft">Voices and music keep their pitch.{empty ? '' : ` It is now ${timeText(sound.seconds)} long.`}</p>
    {:else if sounds.tool === 'pitch' || sounds.tool === 'eq' || sounds.tool === 'echo' || sounds.tool === 'compress' || sounds.tool === 'silence' || sounds.tool === 'noise'}
      {#if sounds.tool === 'noise'}{@render span()}{/if}
      <SoundEffects {sound} tool={sounds.tool} />
    {:else}
      <p>Plays the whole sound backwards.</p>
      <button class="main" onclick={() => sound.apply({ type: 'reverse' })} disabled={empty}>Reverse</button>
      <label class="field">Times in all<input type="number" min="2" max="100" bind:value={sounds.times}></label>
      <button onclick={() => sound.apply({ type: 'repeat', times: Math.min(100, Math.max(2, Math.round(sounds.times || 2))) })} disabled={empty || sound.seconds * Math.min(100, sounds.times || 2) > mostSeconds}>Repeat the sound</button>
    {/if}
  {/snippet}
</Shell>
{#snippet row(tool: 'shrink' | 'convert')}
  <div class="apply">
    {#if sound.working}<button class="wide" onclick={() => sound.stop()}>Stop</button>
    {:else if done}<p class="soft wide" role="status">{tool === 'shrink' ? 'Compressed' : 'Converted'}. Save keeps this file.</p>
    {:else}<button class="wide" onclick={() => sound.convert(sound.settings)} disabled={empty}>See the result</button>{/if}
    {#if sounds.items.length > 1}<button class="wide" onclick={() => sounds.makeAll(tool)} disabled={!!sounds.batch}>{tool === 'shrink' ? 'Compress' : 'Convert'} all {sounds.items.length}{tool === 'convert' ? ` to ${setup.name}` : ''}</button>{/if}
  </div>
{/snippet}
{#snippet span()}
  <div class="pair">
    {#each [['from', 'Start', part?.from ?? 0], ['to', 'End', part?.to ?? sound.seconds]] as const as [name, label, value]}
      <div class="field"><label class="field">{label}<input type="text" inputmode="decimal" value={empty ? '' : timeText(value)} disabled={empty} onchange={(e) => { edge(name, readTime(e.currentTarget.value)); e.currentTarget.value = timeText(sound.selection?.[name] ?? value); }}></label>
        <button onclick={() => edge(name, sound.time)} disabled={empty}>{label} here</button></div>
    {/each}
  </div>
{/snippet}
{#snippet bar()}<Bar undo={() => sound.undo()} redo={() => sound.redo()} canUndo={sound.canUndo} canRedo={sound.canRedo} {about} {actions} notes={sound.error || sounds.batch ? notes : undefined} />{/snippet}
{#snippet about()}
  <p class="name">{sound.name}</p>
  {#if sound.working}<div class="busy soft">Working… {Math.round(sound.progress * 100)}%<progress value={sound.progress} aria-label="Progress"></progress></div>
  {:else if made}<p class="result"><b>{fileSize(made.blob.size)}</b> {sound.built ? '' : `${savedText(sound.size, made.blob.size)} `}<span class="soft">{made.name}</span></p>
  {:else}<p class="result"><b>{timeText(sound.seconds)}</b> {sound.edited || trying ? 'edited ' : sound.built ? 'new ' : 'original '}<span class="soft">{formatName[sound.format]}{sound.built ? '' : `, ${fileSize(sound.size)}`}</span></p>{/if}
{/snippet}
{#snippet actions()}
  {#if sounds.items.length > 1 && changed && !sounds.batch}<button class="all" onclick={() => sounds.saveAll()}>Save all {changed} as zip</button>{/if}
  <button class="format" aria-label="Saves as {kindName(sound.saves)}" title="What Save makes. Click to change it." onclick={() => goTo('audio', 'convert')}>{kindName(sound.saves)}<ChevronDown size={15} /></button>
  <button class="main" title={sound.changed || trying ? '' : 'Nothing to save yet.'} onclick={() => sound.save()} disabled={!(sound.changed || trying) || sound.working}>Save</button>
{/snippet}
{#snippet notes()}
  {#if sound.error}<p role="alert">{sound.error}</p>{/if}
  {#if sounds.batch}<div class="busy"><p class="soft" role="status">Working on {sounds.batch.at} of {sounds.batch.of}…</p><button onclick={() => sounds.stopAll()}>Stop</button></div>{/if}
{/snippet}

<style>
  .clip { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; border-top: 1px solid var(--line); padding-top: 14px; }
  .insert { display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: end; }
  input[type='number'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  .targets { display: grid; } .targets legend + button { border-top-width: 1px; }
  .targets button { display: flex; justify-content: space-between; align-items: center; gap: 12px; text-align: left; border-width: 0 0 1px; border-radius: 0; background: none; padding: 6px 8px; }
  .targets button[aria-pressed='true'] { box-shadow: inset 3px 0 0 var(--accent); background: var(--hover); }
  .targets small { display: block; color: var(--soft); } .targets b { font-variant-numeric: tabular-nums; }
  .setups { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; } .setups legend { grid-column: 1 / -1; } .setups button { padding-inline: 4px; }
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; font-variant-numeric: tabular-nums; }
  :global(.pair) > .field { gap: 6px; align-content: start; }
</style>
