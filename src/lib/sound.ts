import { resample } from './audio/combine';
import { denoise } from './audio/denoise';
import { pauseCuts } from './audio/silence';
import { compress, echo, equalize, shiftPitch } from './audio/effects';
import { toLoudness } from './loudness';

export { eqBands } from './audio/effects';

/** One array of samples, from -1 to 1, for each channel. */
export type Channels = Float32Array<ArrayBuffer>[];
/** An edit to a sound. Times are in seconds of the sound as the edits before it left it. */
export type SoundOp =
  | { type: 'keep' | 'remove' | 'silence'; from: number; to: number }
  | { type: 'volume'; db: number }
  /** As loud as it goes without distorting. */
  | { type: 'level' }
  /** To a loudness in LUFS, with true peaks held under `peak` dB. */
  | { type: 'loudness'; target: number; peak: number }
  | { type: 'fade'; in: number; out: number }
  | { type: 'speed'; percent: number }
  | { type: 'pitch'; semitones: number }
  /** How much each band of `eqBands` is raised or lowered, in dB. */
  | { type: 'eq'; gains: number[] }
  /** `repeats` is how strong each echo is next to the one before, `mix` how loud the echoes are, both in percent. */
  | { type: 'echo'; delay: number; repeats: number; mix: number }
  | { type: 'compress'; threshold: number; ratio: number; makeup: number }
  /** Pauses of at least `pause` seconds under `threshold` dB are cut down to `keep` seconds. */
  | { type: 'shorten'; threshold: number; pause: number; keep: number }
  /** Steady noise taken down by up to `amount` dB, learned from `noise` or else from the quietest moments. */
  | { type: 'denoise'; noise: { from: number; to: number } | null; amount: number }
  | { type: 'reverse' }
  /** The copied sound `clip` goes in place of the part from `from` to `to`, which may be empty. */
  | { type: 'paste'; from: number; to: number; clip: string }
  | { type: 'insert'; at: number; seconds: number }
  /** The whole sound, this many times over. */
  | { type: 'repeat'; times: number };

/** Looks up a copied sound, for pasting. */
export type Clips = (id: string) => { channels: Channels; rate: number } | undefined;

export type SoundFormat = 'opus' | 'mp3' | 'm4a' | 'wav' | 'flac';
export interface SoundSettings { format: SoundFormat; kbps: number; mono: boolean; tags: boolean; /** Whether Convert was used, so that `format` counts. */ convert?: boolean; /** Whether Compress was used, so that `kbps` and `mono` count. */ smaller?: boolean }
export const soundSetups = [
  { format: 'opus', name: 'Opus', kbps: 96, note: 'Smallest files. Plays in browsers, on Android and in most players, but not in some older apps.' },
  { format: 'mp3', name: 'MP3', kbps: 160, note: 'Plays everywhere.' },
  { format: 'm4a', name: 'M4A', kbps: 128, note: 'Smaller than MP3. Plays on phones, computers and in browsers.' },
  { format: 'wav', name: 'WAV', kbps: 0, note: 'Not compressed, so it is large. For editing in other apps.' },
  { format: 'flac', name: 'FLAC', kbps: 0, note: 'Keeps every detail, at about half the size of WAV.' },
] as const;
export const soundRates = [32, 48, 64, 96, 128, 160, 192, 256, 320];
export const defaultSoundSettings: SoundSettings = { format: 'opus', kbps: 96, mono: false, tags: true };
/** `kbps`, or the rate nearest the source's when that is lower: a higher one only makes the file larger. */
export const nearRate = (kbps: number, bitrate: number) => Math.min(kbps, soundRates.reduce((a, b) => (Math.abs(b * 1000 - bitrate) < Math.abs(a * 1000 - bitrate) ? b : a)));
/** Kinds of file whose size follows from the sound alone. */
export const fixedSize = (f: SoundFormat) => f === 'wav' || f === 'flac';
/** The usual rate of a format, or the next one clearly below the source's, so that compressing makes it smaller. */
export const smallerRate = (format: SoundFormat, bitrate: number) => {
  const usual = soundSetups.find((p) => p.format === format)!.kbps || 96;
  return bitrate ? Math.min(usual, soundRates.findLast((k) => k * 1000 < bitrate * 0.9) ?? soundRates[0]) : usual;
};
/** The full options for the encoder. `own` is the sound's kind of file, in high quality. Options without the two marks hold both. */
export function resolveSound(s: SoundSettings, own: SoundSettings): SoundSettings {
  const format = s.convert ?? true ? s.format : own.format, small = s.smaller ?? true;
  return { format, kbps: small ? s.kbps : own.kbps, mono: small && s.mono, tags: s.tags };
}
/** About how large the file would be. FLAC depends on the sound, and is usually near 6 parts in 10 of WAV. */
export const outputBytes = (s: SoundSettings, seconds: number, rate: number, channels: number) =>
  Math.round(seconds * (s.format === 'wav' || s.format === 'flac' ? rate * (s.mono ? 1 : Math.min(2, channels)) * 2 * (s.format === 'flac' ? 0.6 : 1) : s.kbps * 125));

/** Copying a sound for editing takes 4 bytes a sample, so very long ones don't fit in a browser's memory. */
export const mostSamples = 2e8;

const db = (v: number) => 10 ** (v / 20);
const clamp = (v: number) => Math.min(1, Math.max(-1, v));

/** Fades the few milliseconds on both sides of a join, which would otherwise click. */
function soften(c: Float32Array, at: number, n: number) {
  for (let i = 0; i < n; i++) {
    if (at - 1 - i >= 0) c[at - 1 - i] *= i / n;
    if (at + i < c.length) c[at + i] *= i / n;
  }
}

/** The sound with several parts taken out at once. The parts are in order and don't overlap. */
function without(source: Channels, rate: number, cuts: { from: number; to: number }[]): Channels {
  const length = source[0].length, edge = Math.round(rate * 0.003);
  const spans = cuts.map((c) => ({ from: Math.min(length, Math.max(0, Math.round(c.from * rate))), to: Math.min(length, Math.round(c.to * rate)) }));
  const left = length - spans.reduce((n, s) => n + s.to - s.from, 0);
  return source.map((c) => {
    const out = new Float32Array(left), joins: number[] = [];
    let at = 0, from = 0;
    for (const s of spans) {
      out.set(c.subarray(from, s.from), at);
      at += s.from - from;
      from = s.to;
      if (s.from > 0 && s.to < length) joins.push(at);
    }
    out.set(c.subarray(from), at);
    for (const j of joins) soften(out, j, edge);
    return out;
  });
}

function applyOne(source: Channels, rate: number, op: SoundOp, clips?: Clips): Channels {
  const length = source[0].length;
  switch (op.type) {
    case 'keep': case 'remove': case 'silence': {
      const place = (t: number) => Math.min(length, Math.max(0, Math.round(t * rate))), from = place(op.from), to = Math.max(from, place(op.to)), edge = Math.round(rate * 0.003);
      return source.map((c) => {
        if (op.type === 'keep') return c.slice(from, to);
        if (op.type === 'silence') {
          const out = c.slice().fill(0, from, to);
          if (from > 0) soften(out, from, edge);
          if (to < length) soften(out, to, edge);
          return out;
        }
        const out = new Float32Array(length - (to - from));
        out.set(c.subarray(0, from));
        out.set(c.subarray(to), from);
        if (from > 0 && to < length) soften(out, from, edge);
        return out;
      });
    }
    case 'volume': { const k = db(op.db); return source.map((c) => c.map((v) => clamp(v * k))); }
    case 'level': {
      let most = 0;
      for (const c of source) for (const v of c) most = Math.max(most, Math.abs(v));
      const k = most ? db(-1) / most : 1;
      return source.map((c) => c.map((v) => v * k));
    }
    case 'loudness': return toLoudness(source, rate, op.target, op.peak);
    case 'fade': {
      const start = Math.max(1, op.in * rate), end = Math.max(1, op.out * rate);
      return source.map((c) => c.map((v, i) => v * (op.in ? Math.min(1, i / start) : 1) * (op.out ? Math.min(1, (length - 1 - i) / end) : 1)));
    }
    case 'speed': return stretch(source, rate, op.percent / 100);
    case 'pitch': return shiftPitch(source, rate, op.semitones);
    case 'eq': return equalize(source, rate, op.gains);
    case 'echo': return echo(source, rate, op.delay, op.repeats, op.mix);
    case 'compress': return compress(source, rate, op.threshold, op.ratio, op.makeup);
    case 'shorten': return without(source, rate, pauseCuts(source, rate, op.threshold, op.pause, op.keep));
    case 'denoise': return op.amount ? denoise(source, rate, op.noise, op.amount) : source.map((c) => c.slice());
    case 'paste': {
      const clip = clips?.(op.clip);
      if (!clip) return source.map((c) => c.slice());
      // The clip takes on the rate and channels of the sound it goes into.
      const body = resample(clip.channels, clip.rate, rate), { from } = op, place = (t: number) => Math.min(length, Math.max(0, Math.round(t * rate)));
      const put = source.map((_, i) => (source.length === 1 && body.length > 1 ? body[0].map((v, n) => (v + body[1][n]) / 2) : body[Math.min(i, body.length - 1)]));
      return splice(source, rate, place(from), Math.max(place(from), place(op.to)), put);
    }
    case 'insert': {
      const at = Math.min(length, Math.max(0, Math.round(op.at * rate)));
      return splice(source, rate, at, at, source.map(() => new Float32Array(Math.round(op.seconds * rate))));
    }
    case 'repeat': return joined(Array.from({ length: op.times }, () => source), source.length);
    case 'reverse': return source.map((c) => c.toReversed() as Float32Array<ArrayBuffer>);
  }
}

const joined = (parts: Channels[], count: number): Channels => Array.from({ length: count }, (_, c) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p[c].length, 0));
  let at = 0;
  for (const p of parts) { out.set(p[c], at); at += p[c].length; }
  return out;
});

/** Replaces the samples from `from` to `to` with others, with no click where they meet. */
function splice(source: Channels, rate: number, from: number, to: number, put: Channels): Channels {
  const edge = Math.round(rate * 0.003);
  return source.map((c, i) => {
    const middle = put[i], out = new Float32Array(c.length - (to - from) + middle.length);
    out.set(c.subarray(0, from));
    out.set(middle, from);
    out.set(c.subarray(to), from + middle.length);
    if (from > 0) soften(out, from, edge);
    if (from + middle.length < out.length) soften(out, from + middle.length, edge);
    return out;
  });
}

/**
 * Changes the length and keeps the pitch, a piece at a time. Short overlapping pieces are taken from the sound closer
 * together or further apart, each moved a little to where it lines up best with the piece before it (known as WSOLA).
 */
export class Stretcher {
  private readonly hop: number; private readonly reach: number; private readonly step: number; private readonly window: Float32Array;
  /** Sound that is still needed, starting at `base`, and the same mixed to one channel. */
  private kept: Channels; private mix: Float32Array; private base = 0;
  private tail: Channels; private tailWeight: Float32Array;
  private frame = 0; private before = 0; private read = 0; private sent = 0;
  constructor(rate: number, private readonly count: number, private readonly speed: number) {
    this.hop = Math.max(8, Math.round(rate * 0.02));
    this.reach = Math.round(rate * 0.012);
    this.step = Math.max(1, Math.round(rate / 8000));
    const size = this.hop * 2;
    this.window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    this.kept = Array.from({ length: count }, () => new Float32Array(0));
    this.mix = this.kept[0];
    this.tail = Array.from({ length: count }, () => new Float32Array(this.hop));
    this.tailWeight = new Float32Array(this.hop);
  }
  push(more: Channels): Channels {
    const drop = Math.max(0, Math.min(this.before, Math.round(this.frame * this.hop * this.speed) - this.reach - this.step) - this.base);
    this.kept = this.kept[0].length ? joined([this.kept.map((c) => c.subarray(drop)), more], this.count) : more;
    this.base += drop;
    this.read += more[0].length;
    this.mix = this.count === 1 ? this.kept[0] : this.kept[0].map((_, i) => this.kept.reduce((sum, c) => sum + c[i], 0) / this.count);
    return this.work(false);
  }
  /** The rest of the sound. */
  end(): Channels {
    const { hop } = this, total = Math.max(1, Math.round(this.read / this.speed));
    if (this.read < hop * 4 && !this.frame) return this.kept.map((c) => Float32Array.from({ length: total }, (_, i) => c[Math.min(c.length - 1, Math.floor(i * this.speed))] ?? 0));
    const rest = this.work(true, total), last = this.tail.map((c) => c.map((v, i) => (this.tailWeight[i] > 1e-3 ? v / this.tailWeight[i] : v)));
    const left = total - (this.sent - rest[0].length), all = joined([rest, last], this.count).map((c) => c.slice(0, left));
    return all;
  }
  private work(final: boolean, total = Infinity): Channels {
    const { hop, reach, step, window, mix, base, speed } = this, size = hop * 2, out: Channels[] = [], last = final ? this.read - size : Infinity;
    const match = (a: number, b: number) => {
      let sum = 0, energy = 1e-9;
      for (let i = 0; i < hop; i += step) { const v = mix[b - base + i]; sum += mix[a - base + i] * v; energy += v * v; }
      return sum / Math.sqrt(energy);
    };
    for (; this.frame * hop < total; this.frame++) {
      const target = Math.min(last, Math.round(this.frame * hop * speed)), next = Math.min(last, this.before + hop);
      if (!final && (Math.max(target + reach + step, next) + size > this.read || this.read < size * 2)) break;
      let at = target;
      if (this.frame) {
        const search = (from: number, to: number, by: number) => {
          let best = -Infinity;
          for (let p = Math.max(0, from); p <= Math.min(last, to); p += by) { const m = match(next, p); if (m > best) { best = m; at = p; } }
        };
        search(target - reach, target + reach, step);
        if (step > 1) search(at - step, at + step, 1);
      }
      const from = at - base;
      out.push(this.kept.map((c, n) => {
        const tail = this.tail[n], ready = new Float32Array(hop);
        for (let i = 0; i < hop; i++) {
          const weight = this.tailWeight[i] + window[i], v = tail[i] + c[from + i] * window[i];
          ready[i] = weight > 1e-3 ? v / weight : v;
        }
        for (let i = 0; i < hop; i++) tail[i] = c[from + hop + i] * window[hop + i];
        return ready;
      }));
      this.tailWeight = window.slice(hop);
      this.before = at;
      this.sent += hop;
    }
    return joined(out, this.count);
  }
}
function stretch(source: Channels, rate: number, speed: number): Channels {
  if (speed === 1) return source.map((c) => c.slice());
  const s = new Stretcher(rate, source.length, speed), start = s.push(source);
  return joined([start, s.end()], source.length);
}

/** Changes the sample rate, a piece at a time, along a smooth curve through the samples. */
export class Resampler {
  private kept: Channels; private at = 1; // one sample of silence comes first, so every point has a neighbour before it
  private readonly by: number;
  constructor(count: number, from: number, to: number) {
    this.by = from / to;
    this.kept = Array.from({ length: count }, () => new Float32Array(1));
  }
  push(more: Channels): Channels {
    const all = joined([this.kept, more], this.kept.length), length = all[0].length, n = Math.max(0, Math.ceil((length - 2 - this.at) / this.by));
    const out = all.map((c) => {
      const o = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const p = this.at + i * this.by, k = Math.floor(p), t = p - k, a = c[k - 1], b = c[k], d = c[k + 1], e = c[k + 2] ?? d;
        o[i] = b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
      }
      return o;
    });
    const next = this.at + n * this.by, drop = Math.max(0, Math.min(length, Math.floor(next) - 1));
    this.kept = all.map((c) => c.slice(drop));
    this.at = next - drop;
    return out;
  }
  end(): Channels { return this.push(this.kept.map(() => new Float32Array(2))); }
}
/** Makes samples louder or quieter in place, without going over the top. */
export function gain(source: Channels, by: number) {
  if (by) for (const c of source) for (let i = 0, k = db(by); i < c.length; i++) c[i] = clamp(c[i] * k);
}

/** Applies edits in order. The source is never changed, and the result is always a copy. */
export const applyOps = (source: Channels, rate: number, ops: SoundOp[], clips?: Clips): Channels =>
  ops.length ? ops.reduce((s, op) => applyOne(s, rate, op, clips), source) : source.map((c) => c.slice());

/** Samples summed up in one pair of low and high values, so that long sounds draw quickly. */
export const blockSize = 256;
export const blockPeaks = (source: Channels) => peaks(source, Math.ceil(source[0].length / blockSize), blockSize);

/** As `peaks`, but of the samples from `from` to `to` only. Long stretches are read from `blocks`. */
export function windowPeaks(source: Channels, blocks: Float32Array, from: number, to: number, count: number): Float32Array<ArrayBuffer> {
  const each = (to - from) / count, out = new Float32Array(count * 2), length = source[0].length;
  for (let n = 0; n < count; n++) {
    const a = Math.floor(from + n * each), b = Math.min(length, Math.max(a + 1, Math.floor(from + (n + 1) * each)));
    let low = 0, high = 0;
    if (each >= blockSize * 2) for (let k = Math.floor(a / blockSize); k < Math.ceil(b / blockSize); k++) { low = Math.min(low, blocks[k * 2]); high = Math.max(high, blocks[k * 2 + 1]); }
    else for (const c of source) for (let i = a; i < b; i++) { if (c[i] < low) low = c[i]; if (c[i] > high) high = c[i]; }
    out[n * 2] = low; out[n * 2 + 1] = high;
  }
  return out;
}

/** The lowest and highest sample in each of `count` slices, one after the other, for drawing. */
export function peaks(source: Channels, count: number, size?: number): Float32Array<ArrayBuffer> {
  const length = source[0].length, out = new Float32Array(count * 2);
  for (let n = 0; n < count; n++) {
    let low = 0, high = 0;
    const from = size ? n * size : Math.floor((n * length) / count), to = size ? from + size : Math.max(from + 1, Math.floor(((n + 1) * length) / count));
    for (const c of source) for (let i = from; i < Math.min(to, length); i++) { if (c[i] < low) low = c[i]; else if (c[i] > high) high = c[i]; }
    out[n * 2] = low; out[n * 2 + 1] = high;
  }
  return out;
}
