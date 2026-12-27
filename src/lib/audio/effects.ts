/** Equalizer, echo, compressor and pitch, as plain functions from samples to samples. */
import { Resampler, Stretcher, type Channels } from '../sound';
import { eqFilter, filter, type Shape } from './biquad';

export const eqBands: { name: string; hz: number; shape: Shape }[] = [
  { name: 'Bass', hz: 150, shape: 'lowshelf' }, { name: 'Low mids', hz: 350, shape: 'peak' }, { name: 'Mids', hz: 1000, shape: 'peak' },
  { name: 'High mids', hz: 2800, shape: 'peak' }, { name: 'Treble', hz: 5000, shape: 'highshelf' },
];
const clamp = (v: number) => Math.min(1, Math.max(-1, v));
const clipped = (channels: Channels) => { for (const c of channels) for (let i = 0; i < c.length; i++) c[i] = clamp(c[i]); return channels; };

/** Raises or lowers each band by its number of dB. */
export function equalize(source: Channels, rate: number, gains: number[]): Channels {
  const filters = eqBands.flatMap((b, i) => (gains[i] ? [eqFilter(b.shape, rate, b.hz, gains[i])] : []));
  return clipped(source.map((c) => { const out = c.slice(); for (const f of filters) filter(out, f, out); return out; }));
}

/** Repeats of the sound, `delay` seconds apart, each `repeats` percent of the one before, at `mix` percent. */
export function echo(source: Channels, rate: number, delay: number, repeats: number, mix: number): Channels {
  const d = Math.max(1, Math.round(delay * rate)), keep = Math.min(0.9, repeats / 100), level = mix / 100;
  // Room for the repeats until they are 60 dB down, but no more than 8 seconds.
  const times = keep > 0.001 ? Math.ceil(Math.log(0.001) / Math.log(keep)) + 1 : 1;
  const length = source[0].length, total = length + Math.min(d * times, Math.round(rate * 8));
  return clipped(source.map((c) => {
    // First the echoes alone, each made from the sound and the echo before it.
    const out = new Float32Array(total);
    for (let i = d; i < total; i++) out[i] = (i - d < length ? c[i - d] : 0) + keep * out[i - d];
    for (let i = 0; i < total; i++) out[i] = (i < length ? c[i] : 0) + level * out[i];
    return out;
  }));
}

/** Turns parts above `threshold` dB down by `ratio`, then raises everything by `makeup` dB. */
export function compress(source: Channels, rate: number, threshold: number, ratio: number, makeup: number): Channels {
  const out = source.map((c) => c.slice()), length = source[0].length;
  const attack = 1 - Math.exp(-1 / (rate * 0.005)), release = 1 - Math.exp(-1 / (rate * 0.12)), gain = 10 ** (makeup / 20);
  let level = 0;
  for (let i = 0; i < length; i++) {
    // All channels share one gain, so that the sound doesn't move from side to side.
    let most = 0;
    for (const c of source) most = Math.max(most, Math.abs(c[i]));
    level += (most - level) * (most > level ? attack : release);
    const over = level > 0 ? 20 * Math.log10(level) - threshold : -1, g = over > 0 ? 10 ** ((over * (1 / ratio - 1)) / 20) * gain : gain;
    for (const c of out) c[i] = clamp(c[i] * g);
  }
  return out;
}

/** Higher or lower by a number of semitones, at the same length. */
export function shiftPitch(source: Channels, rate: number, semitones: number): Channels {
  const by = 2 ** (semitones / 12), length = source[0].length;
  if (!semitones) return source.map((c) => c.slice());
  // Stretched to `by` times the length, then played that much faster.
  const stretcher = new Stretcher(rate, source.length, 1 / by), resampler = new Resampler(source.length, rate * by, rate);
  const out = source.map(() => new Float32Array(length));
  let at = 0;
  const put = (parts: Channels) => {
    const n = Math.min(parts[0].length, length - at);
    if (n > 0) parts.forEach((p, c) => out[c].set(p.subarray(0, n), at));
    at += Math.max(0, n);
  };
  for (let from = 0; from < length; from += rate * 5) put(resampler.push(stretcher.push(source.map((c) => c.slice(from, from + rate * 5)))));
  put(resampler.push(stretcher.end()));
  put(resampler.end());
  return out;
}
