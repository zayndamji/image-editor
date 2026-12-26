import type { Doc } from './doc';
import { apply, effectiveCrop, matrix, resizedSize, roundCrop, type Matrix } from './geometry';

/** Sizes of each stage: the crop in the original's pixels, the resized picture, and the finished image with its frame. */
export function layout(doc: Doc, w: number, h: number) {
  const crop = roundCrop(effectiveCrop(doc.shape, w, h), doc.shape.angle !== 0);
  const picture = resizedSize(crop.w * doc.upscale.scale, crop.h * doc.upscale.scale, doc.resize);
  const short = Math.min(picture.w, picture.h) / 100;
  const padding = Math.round(doc.frame.padding * short), border = Math.round(doc.frame.border * short);
  const inset = padding + border;
  return {
    crop, picture, padding, border, inset, radius: doc.frame.radius * short,
    out: { w: picture.w + inset * 2, h: picture.h + inset * 2 },
  };
}

/** Source pixels to finished image pixels. */
export function fullMatrix(doc: Doc, w: number, h: number): Matrix {
  const l = layout(doc, w, h), m = matrix(doc.shape, w, h), kx = l.picture.w / l.crop.w, ky = l.picture.h / l.crop.h;
  return [m[0] * kx, m[1] * ky, m[2] * kx, m[3] * ky, m[4] * kx + l.inset, m[5] * ky + l.inset];
}

export function corners(m: Matrix, r: { x: number; y: number; w: number; h: number }) {
  return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) => apply(m, x, y));
}
