import type { Doc } from './doc';
import { apply, effectiveCrop, matrix, resizedSize, roundCrop, type Edits, type Matrix } from './geometry';

/** The shape edits, with a smaller crop when an exact size means cutting off edges. */
export function finalShape(doc: Doc, w: number, h: number): Edits {
  const { mode, fit, value, height } = doc.resize;
  if (mode !== 'exact' || fit !== 'cover' || !height) return doc.shape;
  const c = effectiveCrop(doc.shape, w, h), ratio = value / height, cw = Math.min(c.w, c.h * ratio), ch = cw / ratio;
  return { ...doc.shape, crop: { x: c.x + (c.w - cw) / 2, y: c.y + (c.h - ch) / 2, w: cw, h: ch } };
}

/**
 * Sizes of each stage: the crop in the original's pixels, the image inside the resized picture (smaller only when it
 * has space around it), the resized picture, and the finished image with its frame.
 */
export function layout(doc: Doc, w: number, h: number) {
  const crop = roundCrop(effectiveCrop(finalShape(doc, w, h), w, h), doc.shape.angle !== 0);
  const picture = resizedSize(crop.w * doc.upscale.scale, crop.h * doc.upscale.scale, doc.resize);
  const k = doc.resize.mode === 'exact' && doc.resize.fit === 'contain' ? Math.min(picture.w / crop.w, picture.h / crop.h) : null;
  const inner = k ? { w: Math.max(1, Math.min(picture.w, Math.round(crop.w * k))), h: Math.max(1, Math.min(picture.h, Math.round(crop.h * k))) } : picture;
  const space = { x: Math.floor((picture.w - inner.w) / 2), y: Math.floor((picture.h - inner.h) / 2) };
  const short = Math.min(picture.w, picture.h) / 100;
  const f = doc.frame, padding = Math.round(f.padding * short);
  /** Top, right, bottom, left. */
  const borders = (f.sides ?? [f.border, f.border, f.border, f.border]).map((v) => Math.round(v * short));
  const corners = (f.corners ?? [f.radius, f.radius, f.radius, f.radius]).map((v) => v * short);
  // Room around for the shadow's blur and fall.
  const room = Math.round((f.shadow ?? 0) * short * 0.1);
  const around = padding + room, inset = { x: around + borders[3], y: around + borders[0] };
  return {
    crop, inner, space, picture, padding, borders, corners, room, inset,
    out: { w: picture.w + around * 2 + borders[1] + borders[3], h: picture.h + around * 2 + borders[0] + borders[2] },
  };
}

/** Source pixels to finished image pixels. */
export function fullMatrix(doc: Doc, w: number, h: number): Matrix {
  const l = layout(doc, w, h), m = matrix(finalShape(doc, w, h), w, h), kx = l.inner.w / l.crop.w, ky = l.inner.h / l.crop.h;
  return [m[0] * kx, m[1] * ky, m[2] * kx, m[3] * ky, m[4] * kx + l.inset.x + l.space.x, m[5] * ky + l.inset.y + l.space.y];
}

export function corners(m: Matrix, r: { x: number; y: number; w: number; h: number }) {
  return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) => apply(m, x, y));
}
