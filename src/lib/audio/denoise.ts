/**
 * Takes steady noise, such as hiss or a fan, out of a sound. It is the classic spectral gate: the strength of each
 * frequency in a part with only noise is learned, and wherever the sound is not clearly above that, it is turned down.
 */
import type { Channels } from '../sound';
import { fft } from './fft';
import type { Span } from './silence';

/** Up to `amount` dB is taken off. `noise` is a part that holds only noise, or null to use the quietest moments. */
export function denoise(source: Channels, rate: number, noise: Span | null, amount: number): Channels {
  const length = source[0].length;
  // Frames of about 45 ms, each starting a quarter of a frame after the last.
  const size = 2 ** Math.round(Math.log2(rate * 0.045)), hop = size / 4, bins = size / 2 + 1;
  const window = Float64Array.from({ length: size }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)));
  const re = new Float64Array(size), im = new Float64Array(size);
  const load = (c: Float32Array, at: number) => {
    for (let i = 0; i < size; i++) { re[i] = (c[at + i] ?? 0) * window[i]; im[i] = 0; }
    fft(re, im);
  };
  const first = -(size - hop), frames = Math.ceil((length - first) / hop), floor = 10 ** (-amount / 20);
  return source.map((c) => {
    const profile = noiseProfile(c, rate, noise, size, bins, load, re, im);
    const out = new Float32Array(length), held = new Float32Array(bins).fill(1), gains = new Float32Array(bins);
    for (let f = 0; f < frames; f++) {
      const at = first + f * hop;
      load(c, at);
      for (let k = 0; k < bins; k++) {
        const power = re[k] * re[k] + im[k] * im[k];
        // How far above the noise this is decides how much is kept. Below twice the noise, little is.
        gains[k] = power > 0 ? Math.max(floor, Math.min(1, 1 - (profile[k] * 3) / power)) : floor;
      }
      for (let k = 0; k < bins; k++) {
        // Smoothed across neighbouring frequencies and over time, which avoids a warbling sound.
        const near = (gains[Math.max(0, k - 1)] + gains[k] * 2 + gains[Math.min(bins - 1, k + 1)]) / 4;
        held[k] = near > held[k] ? near : held[k] * 0.6 + near * 0.4;
        re[k] *= held[k]; im[k] *= held[k];
        if (k > 0 && k < size / 2) { re[size - k] *= held[k]; im[size - k] *= held[k]; }
      }
      fft(re, im, true);
      // The window squared, added up over four overlapping frames, is 2.
      for (let i = 0; i < size; i++) { const p = at + i; if (p >= 0 && p < length) out[p] += (re[i] * window[i]) / 2; }
    }
    return out;
  });
}

/** The average power of each frequency in the part with only noise. */
function noiseProfile(c: Float32Array, rate: number, noise: Span | null, size: number, bins: number, load: (c: Float32Array, at: number) => void, re: Float64Array, im: Float64Array) {
  const hop = size / 2, starts: number[] = [];
  const from = noise ? Math.max(0, Math.round(noise.from * rate)) : 0, to = noise ? Math.min(c.length, Math.round(noise.to * rate)) : c.length;
  for (let at = from; at + size <= to; at += hop) starts.push(at);
  if (!starts.length) starts.push(Math.min(from, Math.max(0, c.length - size)));
  let chosen = starts;
  if (!noise) {
    // The quietest tenth of the frames. Digital silence has no noise to learn from, so it is skipped.
    const loud = starts.map((at) => { let sum = 0; for (let i = at; i < at + size && i < c.length; i++) sum += c[i] * c[i]; return { at, sum }; }).filter((f) => f.sum > 1e-9);
    loud.sort((a, b) => a.sum - b.sum);
    chosen = loud.slice(0, Math.max(4, Math.ceil(loud.length / 10))).map((f) => f.at);
  }
  const profile = new Float64Array(bins);
  for (const at of chosen) {
    load(c, at);
    for (let k = 0; k < bins; k++) profile[k] += (re[k] * re[k] + im[k] * im[k]) / chosen.length;
  }
  return profile;
}
