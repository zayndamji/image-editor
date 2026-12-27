<script lang="ts">
  import { eqBands, type SoundOp } from '../lib/sound';
  import { timeText } from '../lib/video';
  import Slider from './Slider.svelte';
  import type { Sound } from './sounds.svelte';

  /** Pitch, equalizer, echo or compressor. Each is heard and drawn at once, and stays when the tool is left. */
  let { sound, tool }: { sound: Sound; tool: 'pitch' | 'eq' | 'echo' | 'compress' | 'silence' | 'noise' } = $props();
  type Of<T> = Extract<SoundOp, { type: T }>;
  const draft = $derived(sound.draft);
  const semitones = $derived(draft?.type === 'pitch' ? draft.semitones : 0);
  const gains = $derived(draft?.type === 'eq' ? draft.gains : eqBands.map(() => 0));
  const echo = $derived<Of<'echo'>>(draft?.type === 'echo' ? draft : { type: 'echo', delay: 0.3, repeats: 40, mix: 40 });
  const comp = $derived<Of<'compress'>>(draft?.type === 'compress' ? draft : { type: 'compress', threshold: -20, ratio: 3, makeup: 4 });
  const pauses = $derived<Of<'shorten'>>(draft?.type === 'shorten' ? draft : { type: 'shorten', threshold: -40, pause: 0.6, keep: 0.25 });
  const noise = $derived<Of<'denoise'>>(draft?.type === 'denoise' ? draft : { type: 'denoise', noise: null, amount: 18 });
  const part = $derived(sound.selection);
  const rooms: [string, number, number, number][] = [['Small room', 0.08, 30, 35], ['Hall', 0.3, 45, 40], ['Far off', 0.6, 40, 50]];
  const amounts: [string, number, number, number][] = [['Gentle', -18, 2, 2], ['Medium', -22, 3, 4], ['Strong', -28, 6, 8]];
  const eq = (i: number, v: number) => { const next = gains.map((g, n) => (n === i ? v : g)); sound.try(next.some(Boolean) ? { type: 'eq', gains: next } : null); };
</script>

{#if tool === 'pitch'}
  <Slider label="Pitch" value={semitones} min={-12} max={12} step={1} unit=" semitones" onchange={(v) => sound.try(v ? { type: 'pitch', semitones: v } : null)} />
  <p class="soft">12 semitones is one octave. The speed stays the same.</p>
{:else if tool === 'eq'}
  {#each eqBands as b, i}
    <Slider label="{b.name} ({b.hz < 1000 ? `${b.hz} Hz` : `${b.hz / 1000} kHz`})" value={gains[i]} min={-12} max={12} step={0.5} unit="dB" onchange={(v) => eq(i, v)} />
  {/each}
{:else if tool === 'echo'}
  <div class="choices">{#each rooms as [name, delay, repeats, mix]}<button aria-pressed={draft?.type === 'echo' && draft.delay === delay && draft.repeats === repeats} onclick={() => sound.try({ type: 'echo', delay, repeats, mix })}>{name}</button>{/each}</div>
  <Slider label="Time between echoes" value={echo.delay} min={0.02} max={1} step={0.01} unit="s" onchange={(v) => sound.try({ ...echo, delay: v })} />
  <Slider label="Repeats" value={echo.repeats} min={0} max={90} step={5} unit="%" onchange={(v) => sound.try({ ...echo, repeats: v })} />
  <Slider label="Echo loudness" value={echo.mix} min={5} max={100} step={5} unit="%" onchange={(v) => sound.try({ ...echo, mix: v })} />
{:else if tool === 'silence'}
  <button class="main" onclick={() => sound.try({ ...pauses })} disabled={draft?.type === 'shorten'}>Find and shorten pauses</button>
  <Slider label="Quieter than" value={pauses.threshold} min={-70} max={-15} step={1} unit="dB" onchange={(v) => sound.try({ ...pauses, threshold: v })} />
  <Slider label="Shortest pause" value={pauses.pause} min={0.1} max={5} step={0.1} unit="s" onchange={(v) => sound.try({ ...pauses, pause: v, keep: Math.min(pauses.keep, v) })} />
  <Slider label="Pause to leave" value={pauses.keep} min={0} max={2} step={0.05} unit="s" onchange={(v) => sound.try({ ...pauses, keep: v, pause: Math.max(pauses.pause, v) })} />
  {#if draft?.type === 'shorten' && !sound.blank}
    <p role="status">{sound.drawn !== draft ? 'Looking for pauses…' : sound.nothingToCut ? 'No pauses that long and quiet were found.' : `Takes out ${timeText(sound.shorter)}.`}</p>
  {/if}
  <p class="soft">Pauses at the very start and end are cut to half of what you leave.</p>
{:else if tool === 'noise'}
  <p class="soft">For steady noise such as hiss, hum or a fan. It does not remove other voices or sudden sounds.</p>
  <button class="main" onclick={() => sound.try({ ...noise, noise: null })} disabled={draft?.type === 'denoise' && !noise.noise}>Reduce noise</button>
  <p class="soft">Or drag across a moment with only noise, then use it as the example.</p>
  <button onclick={() => part && sound.try({ ...noise, noise: part })} disabled={!part}>Learn from the selected part</button>
  <Slider label="Reduce by" value={noise.amount} min={6} max={40} step={1} unit="dB" onchange={(v) => sound.try({ ...noise, amount: v })} />
  {#if draft?.type === 'denoise'}<p class="soft" role="status">{noise.noise ? `Learned from ${timeText(noise.noise.from)} to ${timeText(noise.noise.to)}.` : 'Learned from the quietest moments.'}</p>{/if}
{:else}
  <p class="soft">Makes loud parts quieter, so the whole sound is more even.</p>
  <div class="choices">{#each amounts as [name, threshold, ratio, makeup]}<button aria-pressed={draft?.type === 'compress' && draft.threshold === threshold && draft.ratio === ratio} onclick={() => sound.try({ type: 'compress', threshold, ratio, makeup })}>{name}</button>{/each}</div>
  <Slider label="Starts at" value={comp.threshold} min={-50} max={0} step={1} unit="dB" onchange={(v) => sound.try({ ...comp, threshold: v })} />
  <Slider label="Strength" value={comp.ratio} min={1.5} max={20} step={0.5} unit=" to 1" onchange={(v) => sound.try({ ...comp, ratio: v })} />
  <Slider label="Raise after" value={comp.makeup} min={0} max={24} step={1} unit="dB" onchange={(v) => sound.try({ ...comp, makeup: v })} />
{/if}

<style>
  .choices { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; } .choices button { padding-inline: 4px; }
</style>
