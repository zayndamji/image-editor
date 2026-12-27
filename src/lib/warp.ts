import { apply, matrix, orientedSize, type Edits, type Rect } from './geometry';

// Changes of a picture's geometry that are not a turn or a crop. They are worked out backwards: for every pixel of the
// result, where in the source it comes from. Positions are in pixels of the original, and the result keeps its size.

/** Top left, top right, bottom right, bottom left. */
export type Corners = [[number, number], [number, number], [number, number], [number, number]];
/** `only` also crops to the straightened rectangle. `was` is the shape before, for when it is taken away again. */
export interface Perspective { corners: Corners; only: boolean; was?: Edits }
/** All from -100 to 100, apart from `wave` (0 to 100) and its `length`, a percentage of the shorter side. */
export interface Distort { skewX: number; skewY: number; swirl: number; wave: number; length: number; lens: number }
export const noDistort: Distort = { skewX: 0, skewY: 0, swirl: 0, wave: 0, length: 20, lens: 0 };
export const distorts = (d: Distort) => !!(d.skewX || d.skewY || d.swirl || d.wave || d.lens);

/** Where the chosen corners end up: a rectangle of their natural size, around their middle and inside the picture. */
export function perspectiveRect(c: Corners, W: number, H: number): Rect {
  const side = (a: number, b: number) => Math.hypot(c[a][0] - c[b][0], c[a][1] - c[b][1]);
  let w = Math.max(1, (side(0, 1) + side(3, 2)) / 2), h = Math.max(1, (side(0, 3) + side(1, 2)) / 2);
  const fit = Math.min(1, W / w, H / h);
  w = Math.max(1, Math.round(w * fit)); h = Math.max(1, Math.round(h * fit));
  const middle = [0, 1].map((k) => c.reduce((n, p) => n + p[k], 0) / 4);
  const within = (v: number, most: number) => Math.round(Math.min(most, Math.max(0, v)));
  return { x: within(middle[0] - w / 2, W - w), y: within(middle[1] - h / 2, H - h), w, h };
}

/** The crop that shows exactly the rectangle `r` of the original, after the turns and flips. It takes straightening away. */
export function shapeAround(e: Edits, r: Rect, W: number, H: number): Edits {
  const full = orientedSize(W, H, e.turns), flat = { ...e, angle: 0, crop: { x: 0, y: 0, ...full } }, m = matrix(flat, W, H);
  const a = apply(m, r.x, r.y), b = apply(m, r.x + r.w, r.y + r.h);
  return { ...e, angle: 0, crop: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) } };
}

type Shaped = { perspective: Perspective | null; shape: Edits };
/** The crop and angle from before perspective was straightened, unless the picture was turned or flipped since. */
const shapeBefore = ({ perspective: p, shape: s }: Shaped): Edits => {
  if (!p) return s;
  const was = p.was, same = was && was.turns === s.turns && was.flipH === s.flipH && was.flipV === s.flipV;
  return same ? was : { ...s, crop: null };
};
export function withPerspective(d: Shaped, corners: Corners, only: boolean, W: number, H: number): Shaped {
  const was = d.perspective?.was ?? d.shape;
  return { perspective: { corners, only, was }, shape: only ? shapeAround(d.shape, perspectiveRect(corners, W, H), W, H) : { ...shapeBefore(d), angle: 0 } };
}
export const withoutPerspective = (d: Shaped): Shaped => ({ perspective: null, shape: shapeBefore(d) });

/** The transform that takes the four corners of one shape to those of another (a homography). */
function projection(from: number[][], to: number[][]): (x: number, y: number) => [number, number] {
  const rows = from.flatMap(([x, y], i) => [[x, y, 1, 0, 0, 0, -x * to[i][0], -y * to[i][0], to[i][0]], [0, 0, 0, x, y, 1, -x * to[i][1], -y * to[i][1], to[i][1]]]);
  for (let c = 0; c < 8; c++) {
    let best = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[best][c])) best = r;
    [rows[c], rows[best]] = [rows[best], rows[c]];
    if (!rows[c][c]) return (x, y) => [x, y]; // corners on one line
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = rows[r][c] / rows[c][c];
      for (let i = c; i < 9; i++) rows[r][i] -= k * rows[c][i];
    }
  }
  const [a, b, c, d, e, f, g, h] = rows.map((r, i) => r[8] / r[i]);
  return (x, y) => { const k = g * x + h * y + 1; return [(a * x + b * y + c) / k, (d * x + e * y + f) / k]; };
}

/** Where each point of the result comes from. */
export function mapping(corners: Corners | null, d: Distort, W: number, H: number): (x: number, y: number) => [number, number] {
  const cx = W / 2, cy = H / 2, short = Math.min(W, H), far = Math.hypot(W, H) / 2;
  let back: (x: number, y: number) => [number, number] = (x, y) => [x, y];
  if (corners) {
    const r = perspectiveRect(corners, W, H);
    back = projection([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]], corners);
  }
  const kx = Math.tan(((d.skewX / 100) * Math.PI) / 6), ky = Math.tan(((d.skewY / 100) * Math.PI) / 6);
  const bend = d.lens / 100, factor = (r: number) => 1 + bend * 0.5 * (r * r - 1);
  // Correcting a lens reaches outwards, so it is scaled down until the middle of each side stays inside.
  const room = bend < 0 ? factor(short / 2 / far) : 1;
  const twist = (d.swirl / 100) * Math.PI * 1.5, reach = short / 2;
  const length = Math.max(1, (d.length / 100) * short), high = (d.wave / 100) * length * 0.15;
  const inside = (v: number, most: number) => (v < 0 ? 0 : v > most ? most : v);
  return (x, y) => {
    if (high) [x, y] = [inside(x + high * Math.sin((y / length) * Math.PI * 2), W), inside(y + high * Math.sin((x / length) * Math.PI * 2), H)];
    if (twist) {
      const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
      if (r < reach) {
        const a = twist * (1 - r / reach) ** 2, c = Math.cos(a), s = Math.sin(a);
        x = cx + c * dx - s * dy; y = cy + s * dx + c * dy;
      }
    }
    if (bend) {
      const k = factor(Math.hypot(x - cx, y - cy) / far) / room;
      x = cx + (x - cx) * k; y = cy + (y - cy) * k;
    }
    if (kx || ky) [x, y] = [x - kx * (y - cy), y - ky * (x - cx)];
    return back(x, y);
  };
}

/**
 * Draws the source through `map`, into a picture of the same size. What comes from outside stays clear. The map is
 * worked out every few pixels and drawn straight in between, which can't be seen and is many times quicker.
 */
export function warpPixels(src: Uint8ClampedArray, w: number, h: number, map: (x: number, y: number) => [number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length), step = 6, columns = Math.ceil(w / step) + 1;
  const row = (y: number) => {
    const at = new Float64Array(columns * 2);
    for (let i = 0; i < columns; i++) at.set(map(i * step, y), i * 2);
    return at;
  };
  let above = row(0);
  for (let top = 0; top < h; top += step) {
    const below = row(top + step);
    for (let y = top; y < Math.min(h, top + step); y++) {
      const ty = (y + 0.5 - top) / step;
      for (let x = 0; x < w; x++) {
        const c = (x / step) | 0, i = c * 2, tx = (x + 0.5 - c * step) / step;
        const a = above[i] + (above[i + 2] - above[i]) * tx, b = above[i + 1] + (above[i + 3] - above[i + 1]) * tx;
        const u = a + (below[i] + (below[i + 2] - below[i]) * tx - a) * ty, v = b + (below[i + 1] + (below[i + 3] - below[i + 1]) * tx - b) * ty;
        if (u < -0.01 || v < -0.01 || u > w + 0.01 || v > h + 0.01) continue;
        const px = u < 0.5 ? 0 : u > w - 0.5 ? w - 1 : u - 0.5, py = v < 0.5 ? 0 : v > h - 0.5 ? h - 1 : v - 0.5;
        const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, right = x0 < w - 1 ? 4 : 0, down = y0 < h - 1 ? w * 4 : 0;
        const p = (y0 * w + x0) * 4, o = (y * w + x) * 4;
        const k0 = (1 - fx) * (1 - fy) * src[p + 3], k1 = fx * (1 - fy) * src[p + right + 3], k2 = (1 - fx) * fy * src[p + down + 3], k3 = fx * fy * src[p + down + right + 3];
        const alpha = k0 + k1 + k2 + k3;
        if (!alpha) continue;
        out[o] = (src[p] * k0 + src[p + right] * k1 + src[p + down] * k2 + src[p + down + right] * k3) / alpha;
        out[o + 1] = (src[p + 1] * k0 + src[p + right + 1] * k1 + src[p + down + 1] * k2 + src[p + down + right + 1] * k3) / alpha;
        out[o + 2] = (src[p + 2] * k0 + src[p + right + 2] * k1 + src[p + down + 2] * k2 + src[p + down + right + 2] * k3) / alpha;
        out[o + 3] = alpha;
      }
    }
    above = below;
  }
  return out;
}
