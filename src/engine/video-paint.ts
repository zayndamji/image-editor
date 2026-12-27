import type { Doc } from '../lib/doc';
import { colorsAndEffects } from './effects-gl';
import type { Matrix } from '../lib/geometry';
import { fullMatrix, layout } from '../lib/layout';
import { moveAt } from '../lib/steady';
import type { VideoInfo } from '../lib/video';
import { hdrFilter } from './hdr-gl';
import { drawBackdrop, drawHidden, drawOnTop } from './render';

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
  const { out, picture: whole, inner, space, inset, padding, radius } = layout(doc, w, h), kx = size.w / out.w, ky = size.h / out.h, f = fullMatrix(doc, w, h);
  const spaced = inner.w !== out.w || inner.h !== out.h;
  // The picture with the space of an exact size, inside its frame, and then the picture alone.
  const pane = { x: Math.round(inset * kx), y: Math.round(inset * ky), w: Math.round(whole.w * kx), h: Math.round(whole.h * ky) };
  const at = spaced ? { x: pane.x + Math.round(space.x * kx), y: pane.y + Math.round(space.y * ky), w: Math.max(1, Math.round(inner.w * kx)), h: Math.max(1, Math.round(inner.h * ky)) } : { x: 0, y: 0, ...size };
  const m: Matrix = [f[0] * kx, f[1] * ky, f[2] * kx, f[3] * ky, f[4] * kx, f[5] * ky];
  const fix = info.hdr && info.ramp ? hdrFilter(info.hdr, info.ramp) : null;
  const framed = inset > 0 || radius > 0, effects = colorsAndEffects(doc), more = doc.hide.length + doc.marks.length + doc.stamps.length + doc.text.length > 0 || (doc.subtitles.burn && doc.subtitles.cues.length > 0);
  const base = context(at.w, at.h), top = spaced || framed || ((fix || effects) && more) ? context(size.w, size.h) : base;
  return (put: (ctx: Ctx) => void, time: number): OffscreenCanvas => {
    base.setTransform(m[0], m[1], m[2], m[3], m[4] - at.x, m[5] - at.y);
    if (doc.steady) {
      const { path, strength, most } = doc.steady, { move, zoom } = moveAt(path, strength, most, h / w, time), k = zoom / move.scale;
      base.translate(w / 2, h / 2);
      base.scale(k, k);
      base.rotate(-move.angle);
      base.translate(-w / 2 - move.x * w, -h / 2 - move.y * w);
    }
    put(base);
    base.resetTransform();
    let picture = fix ? fix(base.canvas) : base.canvas;
    if (effects) picture = effects(picture, time);
    if (top === base && !more) return picture;
    if (framed) {
      const p = Math.round(padding * kx), r = radius * kx;
      top.fillStyle = doc.frame.paddingColor ?? '#000000'; // a video has no clear parts
      top.fillRect(0, 0, size.w, size.h);
      if (pane.x > p) {
        top.beginPath();
        top.roundRect(p, p, size.w - p * 2, size.h - p * 2, r);
        top.fillStyle = doc.frame.borderColor;
        top.fill();
      }
      top.save();
      top.beginPath();
      top.roundRect(pane.x, pane.y, pane.w, pane.h, Math.max(0, r - (pane.x - p)));
      top.clip();
    }
    if (at.w < pane.w || at.h < pane.h) {
      if (doc.resize.back === 'blur') drawBackdrop(top, picture, pane.x, pane.y, pane.w, pane.h);
      else { top.fillStyle = doc.resize.fill ?? '#000000'; top.fillRect(pane.x, pane.y, pane.w, pane.h); }
    }
    if (top !== base) top.drawImage(picture, at.x, at.y);
    drawHidden(top, doc, m, time);
    if (framed) top.restore();
    drawOnTop(top, doc, m, w, h, time);
    return top.canvas;
  };
}
