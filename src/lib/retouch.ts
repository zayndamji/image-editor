// Brush strokes on a picture, kept as data: clone, heal, dodge, burn and erase. All on RGBA bytes.

export interface Stroke {
  id: number; kind: 'clone' | 'heal' | 'dodge' | 'burn' | 'erase';
  /** In pixels of the original. */
  points: [number, number][];
  /** The brush's width, as a percentage of the original's shorter side. */
  size: number;
  /** How sharp the brush's edge is, and how strongly it works, from 0 to 100. */
  hard: number; strength: number;
  /** From each painted point to the one it copies, in pixels of the original. For clone and heal. */
  dx: number; dy: number;
}

type Data = Uint8ClampedArray;
type Point = [number, number];

/** How much the brush covers each pixel of a box, from 0 to 255. Parts of one stroke that overlap don't add up. */
export function strokeMask(points: Point[], radius: number, hard: number, x0: number, y0: number, w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h), r = Math.max(0.5, radius), core = Math.min(r - 0.5, r * hard), rim = r + 0.5 - core;
  for (let s = 0; s < Math.max(1, points.length - 1); s++) {
    const [ax, ay] = points[s], [bx, by] = points[s + 1] ?? points[s], vx = bx - ax, vy = by - ay, length = vx * vx + vy * vy;
    const left = Math.max(0, Math.floor(Math.min(ax, bx) - r - x0)), right = Math.min(w, Math.ceil(Math.max(ax, bx) + r + 1 - x0));
    const top = Math.max(0, Math.floor(Math.min(ay, by) - r - y0)), bottom = Math.min(h, Math.ceil(Math.max(ay, by) + r + 1 - y0));
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const px = x + x0 + 0.5 - ax, py = y + y0 + 0.5 - ay, t = length ? Math.min(1, Math.max(0, (px * vx + py * vy) / length)) : 0;
      const far = Math.hypot(px - t * vx, py - t * vy);
      if (far >= r + 0.5) continue;
      const k = far <= core ? 1 : 1 - (far - core) / rim, v = Math.round(k * k * (3 - 2 * k) * 255);
      if (v > mask[y * w + x]) mask[y * w + x] = v;
    }
  }
  return mask;
}

/** The box a stroke can change, with `extra` pixels around it, inside the picture. */
function bounds(points: Point[], radius: number, w: number, h: number, extra: number) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), by = radius + extra;
  const x = Math.max(0, Math.floor(Math.min(...xs) - by)), y = Math.max(0, Math.floor(Math.min(...ys) - by));
  return { x, y, w: Math.max(0, Math.min(w, Math.ceil(Math.max(...xs) + by)) - x), h: Math.max(0, Math.min(h, Math.ceil(Math.max(...ys) + by)) - y) };
}

/** A copy of a box of the picture. What lies outside repeats the edge. */
function patch(d: Data, W: number, H: number, x0: number, y0: number, w: number, h: number): Data {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = Math.min(H - 1, Math.max(0, y + y0)) * W;
    for (let x = 0; x < w; x++) {
      const i = (row + Math.min(W - 1, Math.max(0, x + x0))) * 4, o = (y * w + x) * 4;
      out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2]; out[o + 3] = d[i + 3];
    }
  }
  return out;
}

/**
 * Fills the unknown values from the known ones around them, smoothly: averaged down to ever smaller copies, then filled
 * in again from the small to the large (pull and push). `known` is 1 or 0 for each of `w` by `h` pixels.
 */
function fill(values: Float32Array, known: Float32Array, w: number, h: number) {
  if (w <= 1 && h <= 1) return;
  const sw = Math.ceil(w / 2), sh = Math.ceil(h / 2), small = new Float32Array(sw * sh * 3), weight = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, q = (y >> 1) * sw + (x >> 1), k = known[p];
    weight[q] += k;
    for (let c = 0; c < 3; c++) small[q * 3 + c] += values[p * 3 + c] * k;
  }
  for (let q = 0; q < sw * sh; q++) if (weight[q]) { for (let c = 0; c < 3; c++) small[q * 3 + c] /= weight[q]; weight[q] = 1; }
  fill(small, weight, sw, sh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (known[p]) continue;
    const u = Math.min(sw - 1, Math.max(0, x / 2 - 0.25)), v = Math.min(sh - 1, Math.max(0, y / 2 - 0.25)), x0 = u | 0, y0 = v | 0, x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), tx = u - x0, ty = v - y0;
    for (let c = 0; c < 3; c++) {
      const top = small[(y0 * sw + x0) * 3 + c] * (1 - tx) + small[(y0 * sw + x1) * 3 + c] * tx, low = small[(y1 * sw + x0) * 3 + c] * (1 - tx) + small[(y1 * sw + x1) * 3 + c] * tx;
      values[p * 3 + c] = top * (1 - ty) + low * ty;
    }
  }
}

/** One stroke, in place. Positions and radius are already in this picture's pixels. */
function apply(d: Data, W: number, H: number, s: Stroke, points: Point[], radius: number, dx: number, dy: number) {
  const box = bounds(points, radius, W, H, s.kind === 'heal' ? 3 : 1), { x, y, w, h } = box;
  if (!w || !h) return;
  const mask = strokeMask(points, radius, s.hard / 100, x, y, w, h), strength = s.strength / 100;
  const source = s.kind === 'clone' || s.kind === 'heal' ? patch(d, W, H, x + Math.round(dx), y + Math.round(dy), w, h) : null;
  let tone: Float32Array | null = null;
  if (s.kind === 'heal') {
    // The difference between here and the source is known around the stroke, and spread smoothly across it.
    tone = new Float32Array(w * h * 3);
    const known = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) {
      if (mask[p]) continue;
      known[p] = 1;
      const i = ((y + ((p / w) | 0)) * W + x + (p % w)) * 4;
      for (let c = 0; c < 3; c++) tone[p * 3 + c] = d[i + c] - source![p * 4 + c];
    }
    fill(tone, known, w, h);
  }
  // Dodging and burning bend the middle tones, so black and white stay.
  const bent = s.kind === 'dodge' || s.kind === 'burn'
    ? Uint8ClampedArray.from({ length: 256 }, (_, v) => 255 * (v / 255) ** (s.kind === 'dodge' ? 1 / (1 + strength) : 1 + strength)) : null;
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const p = row * w + col, m = mask[p];
    if (!m) continue;
    const i = ((y + row) * W + x + col) * 4, k = m / 255;
    if (s.kind === 'erase') d[i + 3] = d[i + 3] * (1 - k * strength);
    else if (bent) for (let c = 0; c < 3; c++) d[i + c] += (bent[d[i + c]] - d[i + c]) * k;
    else {
      const a = k * strength;
      for (let c = 0; c < 3; c++) d[i + c] += (source![p * 4 + c] + (tone ? tone[p * 3 + c] : 0) - d[i + c]) * a;
      if (!tone) d[i + 3] += (source![p * 4 + 3] - d[i + 3]) * a;
    }
  }
}

/** The brush's radius in pixels of an original whose shorter side is `short`. */
export const brushRadius = (size: number, short: number) => (size / 100) * short * 0.5;

/** Where a picture's pixels sit: the original point (`x`, `y`) is its corner, with `scale` pixels for each of the original's. */
export interface Placing { x: number; y: number; scale: number; short: number }

/** All strokes, one after the other, in place. */
export function retouch(d: Data, w: number, h: number, strokes: Stroke[], at: Placing = { x: 0, y: 0, scale: 1, short: Math.min(w, h) }) {
  for (const s of strokes) {
    const points = s.points.map(([px, py]): Point => [(px - at.x) * at.scale, (py - at.y) * at.scale]);
    apply(d, w, h, s, points, brushRadius(s.size, at.short) * at.scale, s.dx * at.scale, s.dy * at.scale);
  }
}

/**
 * A place nearby to heal from: of spots around the stroke, the one whose surroundings look most like the surroundings
 * of what is being healed. Returns the offset to it.
 */
export function pickSource(d: Data, w: number, h: number, points: Point[], radius: number): { dx: number; dy: number } {
  const box = bounds(points, radius, w, h, Math.ceil(radius / 2) + 1), { x, y } = box;
  const outer = strokeMask(points, radius * 1.5 + 1, 1, x, y, box.w, box.h), inner = strokeMask(points, radius, 1, x, y, box.w, box.h);
  const ring: number[] = [];
  for (let p = 0; p < outer.length; p++) if (outer[p] > 127 && !inner[p]) ring.push(p);
  const every = Math.max(1, Math.floor(ring.length / 600));
  /** How much the brightness around a spot moved by (dx, dy) varies, as a spread. */
  const texture = (dx: number, dy: number) => {
    let sum = 0, square = 0, n = 0;
    for (let r = 0; r < ring.length; r += every, n++) {
      const p = ring[r], i = ((y + ((p / box.w) | 0) + dy) * w + x + (p % box.w) + dx) * 4, v = (d[i] + d[i + 1] + d[i + 2]) / 3;
      sum += v; square += v * v;
    }
    return Math.sqrt(Math.max(0, square / n - (sum / n) ** 2));
  };
  const here = texture(0, 0);
  let best = { dx: 0, dy: 0 }, least = Infinity;
  for (const step of [1, 1.6]) for (let k = 0; k < 16; k++) {
    const t = (k / 16) * Math.PI * 2;
    // Far enough that the source does not overlap what is healed.
    const reach = (Math.hypot(Math.cos(t) * (box.w - radius), Math.sin(t) * (box.h - radius)) + radius) * step;
    const dx = Math.round(Math.cos(t) * reach), dy = Math.round(Math.sin(t) * reach);
    if (x + dx < 0 || y + dy < 0 || x + dx + box.w > w || y + dy + box.h > h) continue;
    let differ = 0, sum = 0, square = 0, n = 0;
    for (let r = 0; r < ring.length; r += every) {
      const p = ring[r], px = x + (p % box.w), py = y + ((p / box.w) | 0), a = (py * w + px) * 4, b = ((py + dy) * w + px + dx) * 4;
      for (let c = 0; c < 3; c++) { const v = d[b + c] - d[a + c]; sum += v; square += v * v; }
      n += 3;
    }
    // A plain difference in brightness is evened out later, so it counts for less than a difference in pattern.
    // A flat spot differs little from anything, so it must not win where there is grain or texture.
    differ = square / n - 0.8 * (sum / n) ** 2 + 2 * (texture(dx, dy) - here) ** 2;
    if (differ < least) { least = differ; best = { dx, dy }; }
  }
  return best;
}
