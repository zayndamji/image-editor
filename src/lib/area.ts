import { apply, type Matrix } from './geometry';

// A selected part of a picture, as plain data, and the mask it makes. Positions are in pixels of the original.

export interface Area {
  shape: 'rect' | 'oval' | 'free' | 'color';
  /** The box around the shape. A freehand line has its `points` too. */
  x: number; y: number; w: number; h: number;
  points?: [number, number][];
  /** For a similar color: the color, how far others may differ (0 to 100), where it was clicked, and whether only what touches that spot counts. */
  color: string; tolerance: number; at?: [number, number]; connected: boolean;
  /** How soft the edge is, from 0 to 100. */
  feather: number;
  /** Everything but the shape. */
  invert: boolean;
}
export const boxArea = (x: number, y: number, w: number, h: number): Area => ({ shape: 'rect', x, y, w, h, color: '#ffffff', tolerance: 15, connected: true, feather: 0, invert: false });

/** `m` turns the original's pixels into those of the mask. `short` is the original's shorter side. A color needs `pixels`. */
export interface Target { w: number; h: number; m: Matrix; short: number; pixels?: Uint8ClampedArray }

/** How much of every pixel is selected, from 0 to 255. */
export function areaMask(area: Area, t: Target): Uint8Array {
  const mask = new Uint8Array(t.w * t.h);
  if (area.shape === 'color') { if (t.pixels) similar(mask, area, t); }
  else fillPolygon(mask, t.w, t.h, outlineOf(area).map(([x, y]) => { const p = apply(t.m, x, y); return [p.x, p.y]; }));
  if (area.feather > 0) {
    const scale = Math.sqrt(Math.abs(t.m[0] * t.m[3] - t.m[1] * t.m[2]));
    softenMask(mask, t.w, t.h, (area.feather / 100) * t.short * 0.1 * scale);
  }
  if (area.invert) for (let i = 0; i < mask.length; i++) mask[i] = 255 - mask[i];
  return mask;
}

function outlineOf(a: Area): [number, number][] {
  if (a.shape === 'free') return a.points ?? [];
  if (a.shape === 'rect') return [[a.x, a.y], [a.x + a.w, a.y], [a.x + a.w, a.y + a.h], [a.x, a.y + a.h]];
  return Array.from({ length: 360 }, (_, i) => {
    const t = (i / 360) * Math.PI * 2;
    return [a.x + (a.w / 2) * (1 + Math.cos(t)), a.y + (a.h / 2) * (1 + Math.sin(t))];
  });
}

/** Even-odd filling with smooth edges: four lines through each row, with exact ends. */
export function fillPolygon(mask: Uint8Array, w: number, h: number, points: number[][]): void {
  if (points.length < 3) return;
  const ys = points.map((p) => p[1]);
  const top = Math.max(0, Math.floor(Math.min(...ys))), bottom = Math.min(h, Math.ceil(Math.max(...ys)));
  const row = new Float32Array(w + 1), steps = new Float32Array(w + 1), cross: number[] = [];
  for (let y = top; y < bottom; y++) {
    row.fill(0); steps.fill(0);
    for (let s = 0; s < 4; s++) {
      const at = y + (s + 0.5) / 4;
      cross.length = 0;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [x0, y0] = points[j], [x1, y1] = points[i];
        if ((y0 <= at) !== (y1 <= at)) cross.push(x0 + ((at - y0) / (y1 - y0)) * (x1 - x0));
      }
      cross.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cross.length; i += 2) {
        const from = Math.max(0, cross[i]), to = Math.min(w, cross[i + 1]);
        if (to <= from) continue;
        const first = Math.floor(from), last = Math.floor(to);
        if (first === last) { row[first] += to - from; continue; }
        row[first] += first + 1 - from;
        steps[first + 1] += 1; steps[last] -= 1; // whole pixels between
        row[last] += to - last;
      }
    }
    for (let x = 0, run = 0; x < w; x++) { run += steps[x]; mask[y * w + x] = Math.round(Math.min(1, (run + row[x]) / 4) * 255); }
  }
}

/**
 * Three box blurs of one channel, which is close to a Gaussian, in place. A wide one is made on a smaller copy and
 * stretched back, which looks the same and takes a fraction of the time.
 */
export function softenMask(mask: Uint8Array, w: number, h: number, radius: number): void {
  const f = Math.max(1, Math.floor(radius / 12)), sw = Math.ceil(w / f), sh = Math.ceil(h / f), r = Math.round(radius / f / 1.7);
  if (r < 1) return;
  let small = mask;
  if (f > 1) {
    const sum = new Float64Array(sw * sh), count = new Uint32Array(sw * sh);
    for (let y = 0, p = 0; y < h; y++) for (let x = 0, at = ((y / f) | 0) * sw; x < w; x++, p++) { const q = at + ((x / f) | 0); sum[q] += mask[p]; count[q]++; }
    small = Uint8Array.from(sum, (v, i) => Math.round(v / count[i]));
  }
  const line = new Uint8Array(Math.max(sw, sh)), n = r * 2 + 1;
  const pass = (start: number, step: number, length: number) => {
    for (let i = 0; i < length; i++) line[i] = small[start + i * step];
    let sum = line[0] * r;
    for (let i = 0; i <= r; i++) sum += line[Math.min(length - 1, i)];
    for (let i = 0; i < length; i++) {
      small[start + i * step] = (sum + r) / n;
      sum += line[Math.min(length - 1, i + r + 1)] - line[Math.max(0, i - r)];
    }
  };
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < sh; y++) pass(y * sw, 1, sw);
    for (let x = 0; x < sw; x++) pass(x, sw, sh);
  }
  if (f === 1) return;
  for (let y = 0, p = 0; y < h; y++) {
    const v = Math.min(sh - 1, Math.max(0, (y + 0.5) / f - 0.5)), y0 = v | 0, a = y0 * sw, b = Math.min(sh - 1, y0 + 1) * sw, ty = v - y0;
    for (let x = 0; x < w; x++, p++) {
      const u = Math.min(sw - 1, Math.max(0, (x + 0.5) / f - 0.5)), x0 = u | 0, x1 = x0 < sw - 1 ? x0 + 1 : x0, tx = u - x0;
      const top = small[a + x0] + (small[a + x1] - small[a + x0]) * tx, low = small[b + x0] + (small[b + x1] - small[b + x0]) * tx;
      mask[p] = Math.round(top + (low - top) * ty);
    }
  }
}

/** Pixels near the color, with a soft rim. Connected ones are found line by line from where it was clicked. */
function similar(mask: Uint8Array, a: Area, { w, h, m, pixels }: Target) {
  const n = parseInt(a.color.slice(1), 16), R = n >> 16, G = (n >> 8) & 255, B = n & 255;
  const limit = (a.tolerance / 100) * 441.7, soft = Math.max(1, limit * 0.35);
  const match = (p: number) => {
    const i = p * 4;
    if (!pixels![i + 3]) return 0;
    const far = Math.sqrt((pixels![i] - R) ** 2 + (pixels![i + 1] - G) ** 2 + (pixels![i + 2] - B) ** 2);
    return far <= limit ? 255 : far >= limit + soft ? 0 : Math.round(255 * (1 - (far - limit) / soft));
  };
  const seed = a.connected && a.at ? apply(m, a.at[0], a.at[1]) : null;
  // A spot that was cut off can't be followed, so every match counts then.
  if (!seed || seed.x < 0 || seed.y < 0 || seed.x >= w || seed.y >= h) {
    for (let p = 0; p < mask.length; p++) mask[p] = match(p);
    return;
  }
  const open = [Math.floor(seed.y) * w + Math.floor(seed.x)], fits = (p: number) => !mask[p] && match(p) > 0;
  while (open.length) {
    let p = open.pop()!;
    if (!fits(p)) continue;
    const start = p - (p % w), end = start + w;
    while (p > start && fits(p - 1)) p--;
    let above = false, below = false;
    for (; p < end && fits(p); p++) {
      mask[p] = match(p);
      const up = p >= w && fits(p - w), down = p + w < mask.length && fits(p + w);
      if (up && !above) open.push(p - w);
      if (down && !below) open.push(p + w);
      above = up; below = down;
    }
  }
}

/** Where the mask is clear, `after` goes back to `before`, and in between it is a mix of both. */
export function mixByMask(before: Uint8ClampedArray, after: Uint8ClampedArray, mask: Uint8Array): void {
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const k = mask[p];
    if (k === 255) continue;
    for (let c = i; c < i + 4; c++) after[c] = before[c] + ((after[c] - before[c]) * k) / 255;
  }
}

/** Darkens what is not selected, to show a selection on screen. */
export function shade(pixels: Uint8ClampedArray, mask: Uint8Array): void {
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const k = 0.3 + (0.7 * mask[p]) / 255;
    pixels[i] *= k; pixels[i + 1] *= k; pixels[i + 2] *= k;
  }
}
