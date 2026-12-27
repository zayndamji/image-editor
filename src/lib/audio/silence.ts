/** Finding quiet stretches in a sound. */
import type { Channels } from '../sound';

export interface Span { from: number; to: number }

/** Finds the stretches of at least `pause` seconds in which every channel stays under `threshold` dB, from a sound that comes in pieces. */
export class SilenceFinder {
  private readonly out: Span[] = [];
  private readonly step: number;
  private readonly floor: number;
  private at = 0; private filled = 0; private sums: number[] = []; private start: number | null = null;
  constructor(private readonly rate: number, threshold: number, private readonly pause: number) {
    this.step = Math.max(1, Math.round(rate / 100));
    this.floor = 10 ** (threshold / 10);
  }
  private close(end: number) {
    if (this.start !== null && (end - this.start) / this.rate >= this.pause) this.out.push({ from: this.start / this.rate, to: end / this.rate });
    this.start = null;
  }
  private block() {
    if (!this.filled) return;
    if (Math.max(...this.sums) / this.filled < this.floor) this.start ??= this.at; else this.close(this.at);
    this.at += this.filled;
    this.filled = 0;
    this.sums = [];
  }
  push(source: Channels) {
    for (let at = 0; at < source[0].length;) {
      const n = Math.min(this.step - this.filled, source[0].length - at);
      source.forEach((c, k) => {
        let sum = this.sums[k] ?? 0;
        for (let i = at; i < at + n; i++) sum += c[i] * c[i];
        this.sums[k] = sum;
      });
      at += n;
      this.filled += n;
      if (this.filled === this.step) this.block();
    }
  }
  /** The stretches found, in seconds, once everything has been pushed. */
  end(): Span[] { this.block(); this.close(this.at); return this.out; }
}
export function findSilences(source: Channels, rate: number, threshold: number, pause: number): Span[] {
  const finder = new SilenceFinder(rate, threshold, pause);
  finder.push(source);
  return finder.end();
}

/** The parts to take out so that each pause is only `keep` seconds. At the start and end, half of that stays. */
export function pauseCuts(source: Channels, rate: number, threshold: number, pause: number, keep: number): Span[] {
  const seconds = source[0].length / rate;
  return findSilences(source, rate, threshold, Math.max(pause, keep)).map(({ from, to }) => ({
    from: from <= 0 ? 0 : from + keep / 2, to: to >= seconds - 0.001 ? seconds : to - keep / 2,
  })).filter((s) => s.to - s.from > 0.005);
}
