// Crop, turn, flip and straighten as plain data.
//
// The source is turned and flipped first. That gives an upright image of W x H, which is then
// rotated by `angle` degrees around its centre. The crop is a box in the same coordinates, so with
// an angle its corners must stay inside the tilted image.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Edits {
  turns: 0 | 1 | 2 | 3;
  flipH: boolean;
  flipV: boolean;
  angle: number;
  crop: Rect | null;
  /** Cut to a circle (or an oval, if the crop is not square). Photos only. */
  circle?: boolean;
}
export type Matrix = [number, number, number, number, number, number];
export interface Resize {
  mode: 'none' | 'percent' | 'longest' | 'width' | 'height' | 'exact' | 'megapixels'; value: number;
  /** Keep pixels as hard squares, for pixel art, in place of smoothing. */
  sharp?: boolean;
  /** For an exact size, `value` is its width. A different shape is cut to fit, given space around, or stretched. */
  height?: number; fit?: 'cover' | 'contain' | 'stretch';
  /** The color of the space, or null for none. */
  fill?: string | null;
  /** What the space shows: that color, or a blurred copy of the picture. */
  back?: 'color' | 'blur';
}

export const noEdits: Edits = { turns: 0, flipH: false, flipV: false, angle: 0, crop: null };

export function orientedSize(w: number, h: number, turns: number) {
  return turns % 2 ? { w: h, h: w } : { w, h };
}

export function isInside(r: Rect, W: number, H: number, angle: number): boolean {
  const eps = 1e-6 * Math.max(W, H);
  const t = (-angle * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  for (const px of [r.x, r.x + r.w]) for (const py of [r.y, r.y + r.h]) {
    const x = px - W / 2, y = py - H / 2;
    if (Math.abs(x * c - y * s) > W / 2 + eps || Math.abs(x * s + y * c) > H / 2 + eps) return false;
  }
  return true;
}

const mix = (a: Rect, b: Rect, t: number): Rect => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t,
});

/** As far from `from` (which fits) towards `to` as still fits. */
function towards(from: Rect, to: Rect, W: number, H: number, angle: number): Rect {
  if (isInside(to, W, H, angle)) return to;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (isInside(mix(from, to, mid), W, H, angle)) lo = mid; else hi = mid;
  }
  return mix(from, to, lo);
}

/** Limits a changed crop to the image. With `slide`, each axis moves on its own, so it slides along edges. */
export function limitCrop(from: Rect, to: Rect, W: number, H: number, angle: number, slide: boolean): Rect {
  if (!slide) return towards(from, to, W, H, angle);
  const across = towards(from, { ...from, x: to.x, w: to.w }, W, H, angle);
  return towards(across, { ...across, y: to.y, h: to.h }, W, H, angle);
}

/** Shrinks a box around its centre until it fits. */
function shrinkToFit(r: Rect, W: number, H: number, angle: number): Rect {
  const point = { x: r.x + r.w / 2, y: r.y + r.h / 2, w: 0, h: 0 };
  if (isInside(point, W, H, angle)) return towards(point, r, W, H, angle);
  return towards({ x: W / 2, y: H / 2, w: 0, h: 0 }, r, W, H, angle);
}

export function effectiveCrop(e: Edits, w: number, h: number): Rect {
  const { w: W, h: H } = orientedSize(w, h, e.turns);
  return e.crop ?? shrinkToFit({ x: 0, y: 0, w: W, h: H }, W, H, e.angle);
}

/** `base` is the state when the drag began, so tilting back restores the crop. */
export function setAngle(e: Edits, base: Edits, angle: number, w: number, h: number): Edits {
  const { w: W, h: H } = orientedSize(w, h, e.turns);
  return { ...e, angle, crop: base.crop && shrinkToFit(base.crop, W, H, angle) };
}

/** The largest centred box with this width to height ratio. */
export function fitRatio(ratio: number, W: number, H: number, angle: number): Rect {
  const w = Math.min(W, H * ratio), h = w / ratio;
  return shrinkToFit({ x: (W - w) / 2, y: (H - h) / 2, w, h }, W, H, angle);
}

export function turnRight(e: Edits, w: number, h: number): Edits {
  const { h: H } = orientedSize(w, h, e.turns), c = e.crop;
  return {
    ...e, turns: ((e.turns + 1) % 4) as Edits['turns'], flipH: e.flipV, flipV: e.flipH,
    crop: c && { x: H - c.y - c.h, y: c.x, w: c.h, h: c.w },
  };
}

export function turnLeft(e: Edits, w: number, h: number): Edits {
  return turnRight(turnRight(turnRight(e, w, h), w, h), w, h);
}

export function flip(e: Edits, axis: 'h' | 'v', w: number, h: number): Edits {
  const { w: W, h: H } = orientedSize(w, h, e.turns), c = e.crop;
  const angle = e.angle === 0 ? 0 : -e.angle;
  return axis === 'h'
    ? { ...e, angle, flipH: !e.flipH, crop: c && { ...c, x: W - c.x - c.w } }
    : { ...e, angle, flipV: !e.flipV, crop: c && { ...c, y: H - c.y - c.h } };
}

/**
 * Whole pixels, at least one. Both sides round the same way, so a square stays square. On a tilted image
 * the result must stay inside the box, or a corner would show past the picture.
 */
export function roundCrop(r: Rect, tilted = false): Rect {
  const eps = 1e-4, w = Math.floor(r.w + eps), h = Math.floor(r.h + eps);
  let x = Math.floor(r.x + eps), y = Math.floor(r.y + eps), less = 0;
  if (tilted) {
    const moved = { x: Math.ceil(r.x - eps), y: Math.ceil(r.y - eps) };
    if (moved.x !== x || moved.y !== y) less = 1;
    ({ x, y } = moved);
  }
  return { x: x + 0, y: y + 0, w: Math.max(1, w - less), h: Math.max(1, h - less) }; // + 0 turns -0 into 0
}

/** Source pixels to cropped output pixels, as canvas setTransform arguments. */
export function matrix(e: Edits, w: number, h: number): Matrix {
  const { w: W, h: H } = orientedSize(w, h, e.turns);
  const crop = roundCrop(effectiveCrop(e, w, h), e.angle !== 0);
  // Exact integers for the turn, so an untilted image is copied pixel for pixel.
  const [ta, tb, tc, td] = [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]][e.turns];
  const fx = e.flipH ? -1 : 1, fy = e.flipV ? -1 : 1;
  const [a, b, c, d] = [ta * fx, tb * fy, tc * fx, td * fy];
  const t = (e.angle * Math.PI) / 180, cos = e.angle ? Math.cos(t) : 1, sin = e.angle ? Math.sin(t) : 0;
  const m = [a * cos - b * sin, a * sin + b * cos, c * cos - d * sin, c * sin + d * cos];
  return [
    m[0], m[1], m[2], m[3],
    W / 2 - crop.x - (m[0] * w + m[2] * h) / 2,
    H / 2 - crop.y - (m[1] * w + m[3] * h) / 2,
  ].map((v) => v + 0) as Matrix;
}

export function apply(m: Matrix, x: number, y: number) {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

export function invert(m: Matrix): Matrix {
  const k = m[0] * m[3] - m[1] * m[2];
  return [m[3] / k, -m[1] / k, -m[2] / k, m[0] / k, (m[2] * m[5] - m[3] * m[4]) / k, (m[1] * m[4] - m[0] * m[5]) / k];
}

export function resizedSize(w: number, h: number, r: Resize) {
  if (r.mode === 'none' || !(r.value > 0)) return { w, h };
  if (r.mode === 'exact') return { w: r.value, h: r.height ?? h };
  const k = r.mode === 'percent' ? r.value / 100
    : r.mode === 'megapixels' ? Math.sqrt((r.value * 1e6) / (w * h))
    : r.mode === 'longest' ? Math.min(1, r.value / Math.max(w, h))
    : r.mode === 'width' ? r.value / w : r.value / h;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
