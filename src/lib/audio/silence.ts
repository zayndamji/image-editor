/** Finding quiet stretches in a sound. */
import type { Channels } from '../sound';

export interface Span { from: number; to: number }

/** The stretches of at least `pause` seconds in which every channel stays under `threshold` dB, in seconds. */
export function findSilences(source: Channels, rate: number, threshold: number, pause: number): Span[] {
  const length = source[0].length, step = Math.max(1, Math.round(rate / 100)), floor = (10 ** (threshold / 20)) ** 2, out: Span[] = [];
  let start: number | null = null;
  const close = (end: number) => {
    if (start !== null && (end - start) / rate >= pause) out.push({ from: start / rate, to: end / rate });
    start = null;
  };
  for (let at = 0; at < length; at += step) {
    const end = Math.min(length, at + step);
    let most = 0;
    for (const c of source) {
      let sum = 0;
      for (let i = at; i < end; i++) sum += c[i] * c[i];
      most = Math.max(most, sum / (end - at));
    }
    if (most < floor) start ??= at;
    else close(at);
  }
  close(length);
  return out;
}

/** The parts to take out so that each pause is only `keep` seconds. At the start and end, half of that stays. */
export function pauseCuts(source: Channels, rate: number, threshold: number, pause: number, keep: number): Span[] {
  const seconds = source[0].length / rate;
  return findSilences(source, rate, threshold, Math.max(pause, keep)).map(({ from, to }) => ({
    from: from <= 0 ? 0 : from + keep / 2, to: to >= seconds - 0.001 ? seconds : to - keep / 2,
  })).filter((s) => s.to - s.from > 0.005);
}
