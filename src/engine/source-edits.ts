import type { Doc } from '../lib/doc';
import { retouch } from '../lib/retouch';
import { distorts, mapping, warpPixels } from '../lib/warp';
import type { Place } from './protocol';

/** Whether the edits change the source picture itself, before it is cut, turned and colored. */
export const warped = (doc: Doc) => doc.perspective !== null || distorts(doc.distort);
export const editsSource = (doc: Doc) => warped(doc) || doc.retouch.length > 0;

/**
 * The source with its perspective, distortion and brush strokes worked in, `q` times its size, which makes previews quick. The original
 * bitmap comes back when there is nothing to do.
 */
export function editedSource(source: ImageBitmap, doc: Doc, place: Place | undefined, q: number): ImageBitmap | OffscreenCanvas {
  if (!editsSource(doc)) return source;
  const w = Math.max(1, Math.round(source.width * q)), h = Math.max(1, Math.round(source.height * q));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error(`This browser can't handle an image of ${w} x ${h} pixels.`);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  let pixels = ctx.getImageData(0, 0, w, h).data as Uint8ClampedArray;
  if (warped(doc)) {
    // Only a whole picture is warped: see `shown` in upscale.ts.
    const W = place?.w ?? source.width, H = place?.h ?? source.height, sx = w / W, sy = h / H;
    const map = mapping(doc.perspective?.corners ?? null, doc.distort, W, H);
    pixels = warpPixels(pixels, w, h, (x, y) => { const [u, v] = map(x / sx, y / sy); return [u * sx, v * sy]; });
  }
  if (doc.retouch.length) {
    const W = place?.w ?? source.width, H = place?.h ?? source.height, grow = place?.scale ?? 1;
    retouch(pixels, w, h, doc.retouch, { x: place?.x ?? 0, y: place?.y ?? 0, scale: (w / source.width) * grow, short: Math.min(W, H) });
  }
  ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return ctx.canvas;
}
