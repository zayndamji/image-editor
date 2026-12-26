/** One array of samples, from -1 to 1, for each channel. */
export type Channels = Float32Array<ArrayBuffer>[];
/** An edit to a sound. Times are in seconds of the sound as the edits before it left it. */
export type SoundOp =
  | { type: 'keep' | 'remove' | 'silence'; from: number; to: number }
  | { type: 'volume'; db: number }
  /** As loud as it goes without distorting. */
  | { type: 'level' }
  | { type: 'fade'; in: number; out: number }
  | { type: 'speed'; percent: number }
  | { type: 'reverse' };

export type SoundFormat = 'opus' | 'mp3' | 'm4a' | 'wav';
export interface SoundSettings { format: SoundFormat; kbps: number; mono: boolean; tags: boolean }
export const soundSetups = [
  { format: 'opus', name: 'Opus', kbps: 96, note: 'Smallest files. Plays in browsers, on Android and in most players, but not in some older apps.' },
  { format: 'mp3', name: 'MP3', kbps: 160, note: 'Plays everywhere.' },
  { format: 'm4a', name: 'M4A', kbps: 128, note: 'Smaller than MP3. Plays on phones, computers and in browsers.' },
  { format: 'wav', name: 'WAV', kbps: 0, note: 'Not compressed, so it is large. For editing in other apps.' },
] as const;
export const soundRates = [32, 48, 64, 96, 128, 160, 192, 256, 320];
export const defaultSoundSettings: SoundSettings = { format: 'opus', kbps: 96, mono: false, tags: true };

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

function applyOne(source: Channels, rate: number, op: SoundOp): Channels {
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
    case 'fade': {
      const start = Math.max(1, op.in * rate), end = Math.max(1, op.out * rate);
      return source.map((c) => c.map((v, i) => v * (op.in ? Math.min(1, i / start) : 1) * (op.out ? Math.min(1, (length - 1 - i) / end) : 1)));
    }
    case 'speed': return stretch(source, rate, op.percent / 100);
    case 'reverse': return source.map((c) => c.toReversed() as Float32Array<ArrayBuffer>);
  }
}

const joined = (parts: Channels[], count: number): Channels => Array.from({ length: count }, (_, c) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p[c].length, 0));
  let at = 0;
  for (const p of parts) { out.set(p[c], at); at += p[c].length; }
  return out;
});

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
export const applyOps = (source: Channels, rate: number, ops: SoundOp[]): Channels =>
  ops.length ? ops.reduce((s, op) => applyOne(s, rate, op), source) : source.map((c) => c.slice());

/** The lowest and highest sample in each of `count` slices, one after the other, for drawing. */
export function peaks(source: Channels, count: number): Float32Array<ArrayBuffer> {
  const length = source[0].length, out = new Float32Array(count * 2);
  for (let n = 0; n < count; n++) {
    let low = 0, high = 0;
    const from = Math.floor((n * length) / count), to = Math.max(from + 1, Math.floor(((n + 1) * length) / count));
    for (const c of source) for (let i = from; i < Math.min(to, length); i++) { if (c[i] < low) low = c[i]; else if (c[i] > high) high = c[i]; }
    out[n * 2] = low; out[n * 2 + 1] = high;
  }
  return out;
}
