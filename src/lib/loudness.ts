/** Loudness as broadcasters and streaming services measure it (ITU-R BS.1770-4 and EBU R 128). */
import { filter, type Biquad } from './audio/biquad';

/** One array of samples, from -1 to 1, for each channel. */
type Channels = Float32Array<ArrayBuffer>[];

/** The two filters that shape the sound the way ears hear it, worked out for any sample rate. */
function weighting(rate: number): [Biquad, Biquad] {
  let k = Math.tan((Math.PI * 1681.974450955533) / rate), q = 0.7071752369554196;
  const high = 10 ** (3.999843853973347 / 20), mid = high ** 0.4996667741545416;
  let a0 = 1 + k / q + k * k;
  const shelf = { b0: (high + (mid * k) / q + k * k) / a0, b1: (2 * (k * k - high)) / a0, b2: (high - (mid * k) / q + k * k) / a0, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 };
  k = Math.tan((Math.PI * 38.13547087602444) / rate);
  q = 0.5003270373238773;
  a0 = 1 + k / q + k * k;
  return [shelf, { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 }];
}

/** Integrated loudness in LUFS. Silence gives -Infinity. */
export function loudness(source: Channels, rate: number): number {
  const length = source[0].length, step = Math.round(rate / 10), count = Math.floor(length / step);
  // The energy of each tenth of a second, over all channels. A block is four of them, so blocks overlap by three quarters.
  const [shelf, low] = weighting(rate), parts = new Float64Array(Math.max(1, count));
  for (const c of source) {
    const heard = filter(c, shelf);
    filter(heard, low, heard);
    for (let n = 0; n < parts.length; n++) {
      let sum = 0;
      const end = count ? (n + 1) * step : length;
      for (let i = n * step; i < end; i++) sum += heard[i] * heard[i];
      parts[n] += sum;
    }
  }
  const blocks: number[] = [];
  if (count < 4) blocks.push(parts.reduce((a, b) => a + b, 0) / Math.max(1, count ? count * step : length));
  else for (let n = 0; n + 4 <= count; n++) blocks.push((parts[n] + parts[n + 1] + parts[n + 2] + parts[n + 3]) / (4 * step));
  const lufs = (energy: number) => -0.691 + 10 * Math.log10(energy);
  const above = (limit: number) => {
    let sum = 0, n = 0;
    for (const b of blocks) if (lufs(b) > limit) { sum += b; n++; }
    return n ? lufs(sum / n) : -Infinity;
  };
  // Blocks under -70 LUFS are left out, then those 10 dB quieter than the average of the rest.
  const first = above(-70);
  return first === -Infinity ? first : above(Math.max(-70, first - 10));
}

/** Filters that find the three points between two samples, a quarter apart. */
const taps = 6;
const between = [1, 2, 3].map((q) => {
  const at = q / 4, f = Array.from({ length: taps * 2 }, (_, i) => {
    const x = i - (taps - 1) - at, window = 0.5 + 0.5 * Math.cos((Math.PI * x) / taps);
    return (Math.sin(Math.PI * x) / (Math.PI * x)) * window;
  });
  const sum = f.reduce((a, b) => a + b, 0);
  return f.map((v) => v / sum);
});
/** The highest point from one sample up to the next, found by working out the wave between them. */
function peakAt(c: Float32Array, i: number) {
  let most = Math.abs(c[i]);
  if (i < taps - 1 || i + taps >= c.length) return most;
  for (const f of between) {
    let v = 0;
    for (let n = 0; n < taps * 2; n++) v += c[i - taps + 1 + n] * f[n];
    most = Math.max(most, Math.abs(v));
  }
  return most;
}
/** Worth looking between these samples only if one of them is at least this high. */
const near = (c: Float32Array, i: number, floor: number) => Math.abs(c[i]) >= floor || (i + 1 < c.length && Math.abs(c[i + 1]) >= floor);

/** The true peak: the highest point of the wave, including between samples, from 0 up. */
export function truePeak(source: Channels): number {
  let most = 0;
  for (const c of source) for (let i = 0; i < c.length; i++) most = Math.max(most, Math.abs(c[i]));
  for (const c of source) { const floor = most / 2; for (let i = 0; i < c.length; i++) if (near(c, i, floor)) most = Math.max(most, peakAt(c, i)); }
  return most;
}

/**
 * Holds peaks under a ceiling (from 0 to 1) by turning the sound down for a moment around them. It looks ahead, so the
 * volume is already down when a peak arrives, and comes back up smoothly.
 */
export function limit(source: Channels, rate: number, ceiling: number): Channels {
  const length = source[0].length, out = source.map((c) => c.slice()), reach = Math.max(2, Math.round(rate * 0.004));
  const need = new Float32Array(length).fill(1);
  let over = false;
  for (const c of source) for (let i = 0; i < length; i++) {
    if (!near(c, i, ceiling / 2)) continue;
    const peak = peakAt(c, i);
    if (peak <= ceiling) continue;
    over = true;
    // The peak is between this sample and the next, so both are turned down.
    const g = (ceiling * 0.995) / peak;
    if (g < need[i]) need[i] = g;
    if (i + 1 < length && g < need[i + 1]) need[i + 1] = g;
  }
  if (!over) return out;
  // The lowest gain needed within reach on either side, found with a queue of candidates.
  const held = new Float32Array(length), queue = new Int32Array(length);
  for (let i = 0, head = 0, tail = 0, next = 0; i < length; i++) {
    for (; next < length && next <= i + reach * 2; next++) { while (tail > head && need[queue[tail - 1]] >= need[next]) tail--; queue[tail++] = next; }
    while (queue[head] < i - reach * 2) head++;
    held[i] = need[queue[head]];
  }
  const release = 1 - Math.exp(-1 / (rate * 0.08));
  for (let i = 1; i < length; i++) held[i] = Math.min(held[i], held[i - 1] + (1 - held[i - 1]) * release);
  // Averaging over the reach turns the step into a slope. Every value averaged is low enough for this peak.
  let sum = 0, n = 0;
  for (let i = 0; i < reach && i < length; i++) { sum += held[i]; n++; }
  for (let i = 0; i < length; i++) {
    if (i + reach < length) { sum += held[i + reach]; n++; }
    if (i - reach - 1 >= 0) { sum -= held[i - reach - 1]; n--; }
    const g = Math.min(1, sum / n);
    if (g < 1) for (const c of out) c[i] *= g;
  }
  return out;
}

/** Makes a sound as loud as `target` LUFS, with no true peak above `peak` dB. */
export function toLoudness(source: Channels, rate: number, target: number, peak: number): Channels {
  const now = loudness(source, rate);
  if (now === -Infinity) return source.map((c) => c.slice());
  const ceiling = 10 ** (peak / 20);
  let by = target - now, out = source;
  // Limiting takes a little loudness away, so the gain is raised by what was lost and it is done once more.
  for (let pass = 0; pass < 3; pass++) {
    const k = 10 ** (by / 20);
    out = limit(source.map((c) => c.map((v) => v * k)), rate, ceiling);
    const short = target - loudness(out, rate);
    if (Math.abs(short) < 0.2) break;
    by += short;
  }
  return out;
}
