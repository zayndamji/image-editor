import type { Adjust, Curve, Curves, Effects, Look, RemoveColor } from './doc';

// Pixel functions on RGBA bytes. Written here instead of using canvas filters, which Safari lacks.

type Data = Uint8ClampedArray;
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

// Videos do the same on the graphics chip, in `effects-gl.ts`, from the tables and matrix made here.
/** What brightness, contrast and warmth make of each channel, for `n` steps from 0 to 1. Not kept inside 0 and 1. */
export function adjustTables(a: Adjust, n: number): [Float32Array, Float32Array, Float32Array] {
  const curve = (warm: number) => new Float32Array(n).map((_, i) => {
    const v = (i / (n - 1)) ** (2 ** (-a.brightness / 60)); // a gamma curve, so black and white stay put
    const k = a.contrast >= 0 ? 1 + a.contrast / 50 : 1 + a.contrast / 100;
    return ((v - 0.5) * k + 0.5) * (1 + warm);
  });
  return [curve(a.warmth / 400), curve(0), curve(-a.warmth / 400)];
}
/** Hue and saturation as rows of a 3 by 3 matrix. */
export function adjustMatrix(a: Adjust): number[] {
  const t = (a.hue * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), k = 1 + a.saturation / 100;
  // Hue rotation around grey, then saturation, as one matrix.
  const [lr, lg, lb] = [0.2126, 0.7152, 0.0722];
  const hue = [
    lr + c * (1 - lr) - s * lr, lg - c * lg - s * lg, lb - c * lb + s * (1 - lb),
    lr - c * lr + s * 0.143, lg + c * (1 - lg) + s * 0.14, lb - c * lb - s * 0.283,
    lr - c * lr - s * (1 - lr), lg - c * lg + s * lg, lb + c * (1 - lb) + s * lb,
  ];
  const l = [lr, lg, lb];
  return hue.map((v, i) => l[i % 3] * (1 - k) + v * k);
}
export function adjust(d: Data, a: Adjust): void {
  if (!a.brightness && !a.contrast && !a.saturation && !a.warmth && !a.hue) return;
  const [r, g, b] = adjustTables(a, 256).map((t) => t.map((v) => v * 255)), m = adjustMatrix(a);
  const colour = a.hue !== 0 || a.saturation !== 0;
  for (let i = 0; i < d.length; i += 4) {
    const R = r[d[i]], G = g[d[i + 1]], B = b[d[i + 2]];
    if (!colour) { d[i] = R; d[i + 1] = G; d[i + 2] = B; continue; }
    d[i] = m[0] * R + m[1] * G + m[2] * B;
    d[i + 1] = m[3] * R + m[4] * G + m[5] * B;
    d[i + 2] = m[6] * R + m[7] * G + m[8] * B;
  }
}

const steps = 1024;
/** What each lightness from 0 to 1 becomes, in 1024 steps. Black, white and their order always stay. */
export function toneTable(highlights: number, shadows: number): Float32Array {
  // A gamma curve for the dark end that fades out towards white. The bright end is the same thing upside down.
  const dark = (v: number, by: number) => { const w = (1 - v) ** 2; return v * (1 - w) + v ** (2 ** (-by / 100)) * w; };
  return Float32Array.from({ length: steps }, (_, i) => 1 - dark(1 - dark(i / (steps - 1), shadows), -highlights));
}
/** By how much to multiply a pixel whose strongest channel is each of 1024 steps from 0 to 1. */
export const toneFactors = (highlights: number, shadows: number) => toneTable(highlights, shadows).map((v, i) => (i ? Math.min(4, (v * (steps - 1)) / i) : 1));
/**
 * Changes only the bright or dark parts. Every channel changes by the same factor, which keeps the hue. A pixel is as
 * bright as its strongest channel, so strong colours don't count as dark and nothing goes over the top.
 */
export function tone(d: Data, highlights: number, shadows: number): void {
  if (!highlights && !shadows) return;
  const table = toneFactors(highlights, shadows);
  for (let i = 0; i < d.length; i += 4) {
    const k = table[Math.round((Math.max(d[i], d[i + 1], d[i + 2]) / 255) * (steps - 1))];
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
  }
}

/** A smooth curve through the points that never goes above or below its neighbours (Fritsch and Carlson's method). */
export function curveTable(points: Curve): Uint8ClampedArray {
  const n = points.length, slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const m = points.map((_, i) => (i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2));
  slope.forEach((s, i) => {
    if (s === 0) { m[i] = m[i + 1] = 0; return; }
    const a = m[i] / s, b = m[i + 1] / s, r = Math.hypot(a, b);
    if (r > 3) { m[i] = (3 * a * s) / r; m[i + 1] = (3 * b * s) / r; }
  });
  let k = 0;
  return Uint8ClampedArray.from({ length: 256 }, (_, x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    while (x > points[k + 1][0]) k++;
    const [x0, y0] = points[k], [x1, y1] = points[k + 1], w = x1 - x0, t = (x - x0) / w, u = 1 - t;
    return y0 * u * u * (1 + 2 * t) + m[k] * w * t * u * u + y1 * t * t * (3 - 2 * t) - m[k + 1] * w * t * t * u;
  });
}
export const isStraight = (c: Curve) => c.every(([x, y]) => x === y) && c[0][0] === 0 && c.at(-1)![0] === 255;
/** Each color's own curve first, then the one for all. */
export function curves(d: Data, c: Curves): void {
  if (Object.values(c).every(isStraight)) return;
  const all = curveTable(c.all), [r, g, b] = [c.red, c.green, c.blue].map((p) => curveTable(p).map((v) => all[v]));
  for (let i = 0; i < d.length; i += 4) { d[i] = r[d[i]]; d[i + 1] = g[d[i + 1]]; d[i + 2] = b[d[i + 2]]; }
}

/** `level` (0 to 100) is the split point, or how few colours to keep. */
export function look(d: Data, w: number, h: number, kind: Look, level: number): void {
  if (kind === 'none') return;
  if (kind === 'dither') {
    let row = new Float32Array(w + 2), next = new Float32Array(w + 2);
    const split = 255 * (level / 100);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, v = luma(d[i], d[i + 1], d[i + 2]) + row[x + 1], out = v >= split ? 255 : 0;
        const e = v - out;
        row[x + 2] += (e * 7) / 16; next[x] += (e * 3) / 16; next[x + 1] += (e * 5) / 16; next[x + 2] += e / 16;
        d[i] = d[i + 1] = d[i + 2] = out;
      }
      [row, next] = [next, row];
      next.fill(0);
    }
    return;
  }
  const steps = posterSteps(level);
  const step = (v: number) => Math.round((Math.round((v / 255) * (steps - 1)) / (steps - 1)) * 255);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (kind === 'grayscale') d[i] = d[i + 1] = d[i + 2] = luma(r, g, b);
    else if (kind === 'invert') { d[i] = 255 - r; d[i + 1] = 255 - g; d[i + 2] = 255 - b; }
    else if (kind === 'threshold') d[i] = d[i + 1] = d[i + 2] = luma(r, g, b) >= 255 * (level / 100) ? 255 : 0;
    else if (kind === 'posterize') { d[i] = step(r); d[i + 1] = step(g); d[i + 2] = step(b); }
    else {
      d[i] = 0.393 * r + 0.769 * g + 0.189 * b;
      d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b;
      d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
    }
  }
}

/** How many steps a channel keeps with fewer colors: 8 down to 2. */
export const posterSteps = (level: number) => Math.round(8 - (level / 100) * 6);
/** Settings as pixels, for a picture whose shorter side is `short`. */
export const sizes = (e: Effects, short: number) => ({
  blur: (e.blur / 100) * short * 0.05, sharpen: Math.max(1, short / 1200), amount: e.sharpen / 40, pixelate: Math.max(2, (e.pixelate / 100) * short * 0.12),
});
/** Three box blurs, which is very close to a Gaussian blur. Returns new pixels. */
export function blur(src: Data, w: number, h: number, radius: number): Data {
  const r = Math.max(1, Math.round(radius)), n = r * 2 + 1;
  let a = new Float32Array(src.length), b = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const k = src[i + 3];
    a[i] = src[i] * k; a[i + 1] = src[i + 1] * k; a[i + 2] = src[i + 2] * k; a[i + 3] = k;
  }
  const pass = (from: Float32Array, to: Float32Array, lines: number, length: number, lineStep: number, step: number) => {
    for (let l = 0; l < lines; l++) for (let c = 0; c < 4; c++) {
      const at = (i: number) => from[l * lineStep + Math.min(length - 1, Math.max(0, i)) * step + c];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < length; i++) {
        to[l * lineStep + i * step + c] = sum / n;
        sum += at(i + r + 1) - at(i - r);
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, h, w, w * 4, 4);
    pass(b, a, w, h, 4, w * 4);
  }
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const k = a[i + 3];
    if (k <= 0) continue;
    out[i] = a[i] / k; out[i + 1] = a[i + 1] / k; out[i + 2] = a[i + 2] / k; out[i + 3] = k;
  }
  return out;
}

export function sharpen(src: Data, w: number, h: number, radius: number, amount: number): Data {
  const soft = blur(src, w, h, radius), out = new Uint8ClampedArray(src);
  for (let i = 0; i < src.length; i++) if (i % 4 !== 3) out[i] = src[i] + (src[i] - soft[i]) * amount;
  return out;
}

export function pixelate(d: Data, w: number, h: number, size: number): void {
  const s = Math.max(1, Math.round(size));
  for (let by = 0; by < h; by += s) for (let bx = 0; bx < w; bx += s) {
    const ex = Math.min(w, bx + s), ey = Math.min(h, by + s);
    let r = 0, g = 0, b = 0, a = 0;
    for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) {
      const i = (y * w + x) * 4, k = d[i + 3];
      r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; a += k;
    }
    const n = (ex - bx) * (ey - by), k = a || 1;
    for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) {
      const i = (y * w + x) * 4;
      d[i] = r / k; d[i + 1] = g / k; d[i + 2] = b / k; d[i + 3] = a / n;
    }
  }
}

export function noise(d: Data, amount: number): void {
  let seed = 1; // the same grain every time, so results don't change between previews
  for (let i = 0; i < d.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const v = ((seed >>> 16) / 65535 - 0.5) * amount * 2.55;
    d[i] += v; d[i + 1] += v; d[i + 2] += v;
  }
}

export function vignette(d: Data, w: number, h: number, amount: number): void {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5) / w - 0.5, dy = (y + 0.5) / h - 0.5;
    const k = 1 - (amount / 100) * Math.min(1, Math.max(0, (dx * dx + dy * dy) * 2.2 - 0.12)), i = (y * w + x) * 4;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
  }
}

export function opacity(d: Data, percent: number): void {
  if (percent < 100) for (let i = 3; i < d.length; i += 4) d[i] = (d[i] * percent) / 100;
}

export function removeColor(d: Data, w: number, h: number, o: RemoveColor): void {
  if (!o.on) return;
  const [r, g, b] = hexToRgb(o.color), limit = (o.tolerance / 100) * 441.7, soft = Math.max(1, limit * 0.35);
  // How much stays: 0 for a match, rising to 1 just past the tolerance, so edges are smooth.
  const keep = (i: number) => Math.min(1, Math.max(0, (Math.hypot(d[i] - r, d[i + 1] - g, d[i + 2] - b) - limit) / soft));
  const clear = (i: number, k: number) => { d[i + 3] *= k; };
  if (!o.edgesOnly) {
    for (let i = 0; i < d.length; i += 4) { const k = keep(i); if (k < 1) clear(i, k); }
    return;
  }
  const seen = new Uint8Array(w * h), stack: number[] = [];
  const visit = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    const k = keep(p * 4);
    if (k === 0) stack.push(p);
    if (k < 1) clear(p * 4, k);
  };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop()!, x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
}
