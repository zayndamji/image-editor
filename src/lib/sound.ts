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

/**
 * Changes the length and keeps the pitch. Short overlapping pieces are taken from the sound closer together or
 * further apart, each moved a little to where it lines up best with the piece before it (known as WSOLA).
 */
function stretch(source: Channels, rate: number, speed: number): Channels {
  const length = source[0].length, total = Math.max(1, Math.round(length / speed));
  const hop = Math.max(8, Math.round(rate * 0.02)), size = hop * 2, reach = Math.round(rate * 0.012), step = Math.max(1, Math.round(rate / 8000));
  if (speed === 1 || length < size * 2) return source.map((c) => Float32Array.from({ length: total }, (_, i) => c[Math.min(length - 1, Math.floor(i * speed))]));
  const mix = source.length === 1 ? source[0] : source[0].map((_, i) => source.reduce((sum, c) => sum + c[i], 0) / source.length);
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const out = source.map(() => new Float32Array(total)), weight = new Float32Array(total), last = length - size;
  const match = (a: number, b: number, by: number) => {
    let sum = 0, energy = 1e-9;
    for (let i = 0; i < hop; i += by) { const v = mix[b + i]; sum += mix[a + i] * v; energy += v * v; }
    return sum / Math.sqrt(energy);
  };
  let before = 0;
  for (let k = 0; k * hop < total; k++) {
    const target = Math.min(last, Math.round(k * hop * speed));
    let at = target;
    if (k) {
      const next = Math.min(last, before + hop), search = (from: number, to: number, by: number) => {
        let best = -Infinity;
        for (let p = Math.max(0, from); p <= Math.min(last, to); p += by) { const m = match(next, p, step); if (m > best) { best = m; at = p; } }
      };
      search(target - reach, target + reach, step);
      if (step > 1) search(at - step, at + step, 1);
    }
    for (let i = 0, to = k * hop; i < size && to < total; i++, to++) {
      for (let c = 0; c < out.length; c++) out[c][to] += source[c][at + i] * window[i];
      weight[to] += window[i];
    }
    before = at;
  }
  for (const c of out) for (let i = 0; i < total; i++) if (weight[i] > 1e-3) c[i] /= weight[i];
  return out;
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
