import type { Doc } from '../lib/doc';
import { colorsAndEffects } from './effects-gl';
import type { Matrix } from '../lib/geometry';
import { fullMatrix, layout } from '../lib/layout';
import type { VideoInfo } from '../lib/video';
import { hdrFilter } from './hdr-gl';
import { drawHidden, drawOnTop } from './render';

type Ctx = OffscreenCanvasRenderingContext2D;
const context = (w: number, h: number): Ctx => {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: false })!;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
};

/**
 * Returns a function that draws one frame of a video with the edits applied. The saved file and the preview both use
 * it. `put` draws the frame at w by h, and `time` is its place in the original, in seconds. The canvas it returns is
 * used again for the next frame.
 */
export function painter(doc: Doc, w: number, h: number, size: { w: number; h: number }, info: Pick<VideoInfo, 'hdr' | 'ramp'>) {
  const { out, inner, space } = layout(doc, w, h), kx = size.w / out.w, ky = size.h / out.h, f = fullMatrix(doc, w, h);
  const spaced = inner.w !== out.w || inner.h !== out.h;
  // Where the picture is, when there is space around it.
  const at = spaced ? { x: Math.round(space.x * kx), y: Math.round(space.y * ky), w: Math.max(1, Math.round(inner.w * kx)), h: Math.max(1, Math.round(inner.h * ky)) } : { x: 0, y: 0, ...size };
  const m: Matrix = [f[0] * kx, f[1] * ky, f[2] * kx, f[3] * ky, f[4] * kx, f[5] * ky];
  const fix = info.hdr && info.ramp ? hdrFilter(info.hdr, info.ramp) : null;
  const effects = colorsAndEffects(doc), more = doc.hide.length + doc.marks.length + doc.stamps.length + doc.text.length > 0 || (doc.subtitles.burn && doc.subtitles.cues.length > 0);
  const base = context(at.w, at.h), top = spaced || ((fix || effects) && more) ? context(size.w, size.h) : base;
  return (put: (ctx: Ctx) => void, time: number): OffscreenCanvas => {
    base.setTransform(m[0], m[1], m[2], m[3], m[4] - at.x, m[5] - at.y);
    put(base);
    base.resetTransform();
    let picture = fix ? fix(base.canvas) : base.canvas;
    if (effects) picture = effects(picture, time);
    if (top === base && !more) return picture;
    if (spaced) {
      top.fillStyle = doc.resize.fill ?? '#000000';
      top.fillRect(0, 0, size.w, size.h);
    }
    if (top !== base) top.drawImage(picture, at.x, at.y);
    drawHidden(top, doc, m, time);
    drawOnTop(top, doc, m, w, h, time);
    return top.canvas;
  };
}
