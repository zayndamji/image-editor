import type { Channels } from './sound';

// Sounds laid over another one, such as music under a video. Times are in seconds of the finished result.

/** `at` is when it starts. With `loop` it repeats until the end. */
export interface Layer { at: number; volume: number; fadeIn: number; fadeOut: number; loop: boolean }

/** When a layer stops: with its own sound, or with the result. */
export const layerEnd = (l: Layer, seconds: number, total: number) => (l.loop ? total : Math.min(total, l.at + seconds));

/** How loud a layer is at a moment, from its volume and fades. 0 outside of it. */
export function layerGain(l: Layer, seconds: number, total: number, time: number): number {
  const end = layerEnd(l, seconds, total);
  if (time < l.at || time >= end) return 0;
  const rise = l.fadeIn ? Math.min(1, (time - l.at) / l.fadeIn) : 1, fall = l.fadeOut ? Math.min(1, (end - time) / l.fadeOut) : 1;
  return 10 ** (l.volume / 20) * Math.min(rise, fall);
}

/** Adds samples to `out`, which starts at `time`, and keeps the sum in range. One channel goes to all, and more than `out` has are averaged. */
export function mixInto(out: Channels, from: Channels, rate: number, time: number, gain: (time: number) => number) {
  const n = Math.min(out[0].length, from[0].length), down = out.length === 1 && from.length > 1;
  for (let i = 0; i < n; i++) {
    const k = gain(time + i / rate);
    if (k) for (let c = 0; c < out.length; c++) {
      const v = down ? (from[0][i] + from[1][i]) / 2 : from[Math.min(c, from.length - 1)][i];
      out[c][i] = Math.min(1, Math.max(-1, out[c][i] + v * k));
    }
  }
}
