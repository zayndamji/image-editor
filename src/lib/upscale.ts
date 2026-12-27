import type { Doc } from './doc';
import { distorts } from './warp';
import { apply, effectiveCrop, invert, matrix, roundCrop, type Rect } from './geometry';

/** A scale of 1 means the upscaler is not used. */
export interface Upscale { scale: 1 | 2 | 4 }
export const noUpscale: Upscale = { scale: 1 };

/** What to upscale: a part of the original, in its pixels. */
export interface Wanted extends Upscale { rect: Rect }

/** The part of the original that shows after the crop, with some pixels around it. */
function shown(doc: Doc, w: number, h: number, around: number): Rect {
  if (doc.perspective || distorts(doc.distort)) return { x: 0, y: 0, w, h }; // any part may be bent into view
  const crop = roundCrop(effectiveCrop(doc.shape, w, h), doc.shape.angle !== 0), back = invert(matrix(doc.shape, w, h));
  const points = [[0, 0], [crop.w, 0], [crop.w, crop.h], [0, crop.h]].map(([x, y]) => apply(back, x, y));
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y), near = 1e-6; // rounding in the matrix must not add a pixel
  const x = Math.max(0, Math.floor(Math.min(...xs) + near) - around), y = Math.max(0, Math.floor(Math.min(...ys) + near) - around);
  return { x, y, w: Math.min(w, Math.ceil(Math.max(...xs) - near) + around) - x, h: Math.min(h, Math.ceil(Math.max(...ys) - near) + around) - y };
}
/** The model sees up to 27 pixels around each one, so the crop's edges come out the same as in the whole image. */
export const wanted = (doc: Doc, w: number, h: number): Wanted => ({ ...doc.upscale, rect: shown(doc, w, h, 32) });

export function covers(made: Wanted, doc: Doc, w: number, h: number): boolean {
  const need = shown(doc, w, h, 2), { rect: r } = made;
  return made.scale === doc.upscale.scale
    && r.x <= need.x && r.y <= need.y && r.x + r.w >= need.x + need.w && r.y + r.h >= need.y + need.h;
}

/** 70 million pixels take 280 MB and let a 16 megapixel photo double. 16,384 is the longest side Safari can draw. */
export function tooLarge(doc: Doc, w: number, h: number): boolean {
  const { rect, scale } = wanted(doc, w, h);
  return rect.w * rect.h * scale * scale > 70e6 || Math.max(rect.w, rect.h) * scale > 16_384;
}

/** Gives clear pixels the colour of the nearest visible ones. Otherwise the model mixes in black along edges. */
export function fillHidden(px: Uint8ClampedArray, w: number, h: number) {
  const known = new Uint8Array(w * h), clear = (i: number) => px[i * 4 + 3] < 8;
  for (let i = 0; i < known.length; i++) known[i] = clear(i) ? 0 : 1;
  const around = (i: number, visit: (j: number) => void) => {
    const x = i % w, y = (i - x) / w;
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) if (u !== x || v !== y) visit(v * w + u);
  };
  let edge: number[] = [];
  for (let i = 0; i < known.length; i++) if (!known[i]) { let near = false; around(i, (j) => { near ||= known[j] === 1; }); if (near) { edge.push(i); } }
  for (let step = 0; step < 32 && edge.length; step++) {
    const next: number[] = [];
    for (const i of edge) {
      let r = 0, g = 0, b = 0, n = 0;
      around(i, (j) => { if (known[j] === 1) { r += px[j * 4]; g += px[j * 4 + 1]; b += px[j * 4 + 2]; n++; } });
      px[i * 4] = r / n; px[i * 4 + 1] = g / n; px[i * 4 + 2] = b / n;
      known[i] = 2; // filled in this step, so not used until the next
    }
    for (const i of edge) known[i] = 1;
    for (const i of edge) around(i, (j) => { if (!known[j]) { known[j] = 3; next.push(j); } });
    for (const i of next) known[i] = 0;
    edge = next;
  }
}
