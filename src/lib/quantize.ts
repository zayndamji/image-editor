// Reduces an image to a palette: median cut, a few k-means rounds, then error-diffusion dithering.

export interface Indexed { palette: Uint8Array; indices: Uint8Array }

/** The exact palette when the image has at most `max` colours, otherwise null. */
function exact(src: Uint8ClampedArray, n: number, max: number): Indexed | null {
  const seen = new Map<number, number>(), indices = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const key = src[p + 3] === 0 ? 0 : ((src[p] << 24) | (src[p + 1] << 16) | (src[p + 2] << 8) | src[p + 3]) >>> 0;
    let at = seen.get(key);
    if (at === undefined) {
      if (seen.size === max) return null;
      seen.set(key, (at = seen.size));
    }
    indices[i] = at;
  }
  return { palette: new Uint8Array([...seen.keys()].flatMap((k) => [k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255, k & 255])), indices };
}

const WEIGHT = [2, 4, 3, 4]; // roughly how visible an error in R, G, B and opacity is

function nearest(pal: Float32Array, n: number, r: number, g: number, b: number, a: number) {
  let best = 0, least = Infinity;
  for (let i = 0; i < n; i++) {
    const p = i * 4, dr = pal[p] - r, dg = pal[p + 1] - g, db = pal[p + 2] - b, da = pal[p + 3] - a;
    const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db + 4 * da * da;
    if (d < least) { least = d; best = i; }
  }
  return best;
}

export function quantize(src: Uint8ClampedArray, w: number, h: number, max: number, strength = 0.85): Indexed {
  const n = w * h, few = exact(src, n, max);
  if (few) return few;

  // Count similar colours together: 5 bits per colour channel, 3 for opacity.
  const slots = new Map<number, number[]>();
  let clear = false;
  for (let p = 0; p < n * 4; p += 4) {
    const a = src[p + 3];
    if (a === 0) { clear = true; continue; }
    const key = ((src[p] >> 3) << 13) | ((src[p + 1] >> 3) << 8) | ((src[p + 2] >> 3) << 3) | (a >> 5);
    const s = slots.get(key);
    if (s) { s[0] += src[p]; s[1] += src[p + 1]; s[2] += src[p + 2]; s[3] += a; s[4]++; }
    else slots.set(key, [src[p], src[p + 1], src[p + 2], a, 1]);
  }
  const bins = [...slots.values()].map((s) => [s[0] / s[4], s[1] / s[4], s[2] / s[4], s[3] / s[4], s[4]]);

  // Median cut: keep splitting the group with the largest spread.
  const measure = (group: number[][]) => {
    let axis = 0, spread = -1, count = 0;
    for (const b of group) count += b[4];
    for (let c = 0; c < 4; c++) {
      let mean = 0, v = 0;
      for (const b of group) mean += b[c] * b[4];
      mean /= count;
      for (const b of group) v += (b[c] - mean) ** 2 * b[4];
      if (v * WEIGHT[c] > spread) { spread = v * WEIGHT[c]; axis = c; }
    }
    return { group, axis, spread, count };
  };
  const limit = max - (clear ? 1 : 0);
  const groups = [measure(bins)];
  while (groups.length < limit) {
    let pick = -1;
    groups.forEach((g, i) => { if (g.group.length > 1 && (pick < 0 || g.spread > groups[pick].spread)) pick = i; });
    if (pick < 0) break;
    const { group, axis, count } = groups[pick];
    group.sort((a, b) => a[axis] - b[axis]);
    let cut = 1, sum = group[0][4];
    while (cut < group.length - 1 && sum + group[cut][4] <= count / 2) sum += group[cut++][4];
    groups.splice(pick, 1, measure(group.slice(0, cut)), measure(group.slice(cut)));
  }

  const size = groups.length, pal = new Float32Array(size * 4);
  groups.forEach(({ group, count }, i) => {
    for (let c = 0; c < 4; c++) pal[i * 4 + c] = group.reduce((s, b) => s + b[c] * b[4], 0) / count;
  });
  for (let round = 0; round < 3; round++) {
    const sums = new Float64Array(size * 5);
    for (const b of bins) {
      const at = nearest(pal, size, b[0], b[1], b[2], b[3]) * 5;
      for (let c = 0; c < 4; c++) sums[at + c] += b[c] * b[4];
      sums[at + 4] += b[4];
    }
    for (let i = 0; i < size; i++) if (sums[i * 5 + 4]) for (let c = 0; c < 4; c++) pal[i * 4 + c] = sums[i * 5 + c] / sums[i * 5 + 4];
  }

  const total = size + (clear ? 1 : 0), palette = new Uint8Array(total * 4);
  for (let i = 0; i < size * 4; i++) palette[i] = pal[i] = Math.round(pal[i]);

  return { palette, indices: mapColors(src, w, h, palette, strength) };
}

/** Each pixel as the number of the nearest color of an RGBA palette. A clear entry, if any, has to be last. */
export function mapColors(src: Uint8ClampedArray, w: number, h: number, palette: Uint8Array, strength = 0): Uint8Array {
  const clear = palette.length > 0 && palette[palette.length - 1] === 0, size = palette.length / 4 - (clear ? 1 : 0), pal = Float32Array.from(palette.subarray(0, size * 4));
  // Floyd-Steinberg dithering (none at a strength of 0), with nearest colours remembered per small cube of colour space.
  const indices = new Uint8Array(w * h), cache = new Int16Array(1 << 21).fill(-1);
  let row = new Float32Array((w + 2) * 3), next = new Float32Array((w + 2) * 3);
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, p = i * 4, e = (x + 1) * 3, a = src[p + 3];
      if (a === 0 && clear) { indices[i] = size; continue; }
      const r = clamp(src[p] + row[e]), g = clamp(src[p + 1] + row[e + 1]), b = clamp(src[p + 2] + row[e + 2]);
      const key = ((r >> 2) << 15) | ((g >> 2) << 9) | ((b >> 2) << 3) | (a >> 5);
      let at = cache[key];
      if (at < 0) at = cache[key] = nearest(pal, size, r, g, b, a);
      indices[i] = at;
      const er = (r - pal[at * 4]) * strength, eg = (g - pal[at * 4 + 1]) * strength, eb = (b - pal[at * 4 + 2]) * strength;
      row[e + 3] += er * 7 / 16; row[e + 4] += eg * 7 / 16; row[e + 5] += eb * 7 / 16;
      next[e - 3] += er * 3 / 16; next[e - 2] += eg * 3 / 16; next[e - 1] += eb * 3 / 16;
      next[e] += er * 5 / 16; next[e + 1] += eg * 5 / 16; next[e + 2] += eb * 5 / 16;
      next[e + 3] += er / 16; next[e + 4] += eg / 16; next[e + 5] += eb / 16;
    }
    [row, next] = [next, row];
    next.fill(0);
  }
  return indices;
}
