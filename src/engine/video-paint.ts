import type { Doc } from '../lib/doc';
import { colorsAndEffects } from './effects-gl';
import type { Matrix } from '../lib/geometry';
import { fullMatrix, layout } from '../lib/layout';
import { moveAt } from '../lib/steady';
import type { VideoInfo } from '../lib/video';
import { hdrFilter } from './hdr-gl';
import { drawBackdrop, drawHidden, drawOnTop, frame } from './render';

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
  const { out, picture: whole, inner, space, inset, padding, room, borders, corners } = layout(doc, w, h), kx = size.w / out.w, ky = size.h / out.h, f = fullMatrix(doc, w, h);
  const framed = whole.w !== out.w || whole.h !== out.h || corners.some(Boolean), spaced = inner.w !== whole.w || inner.h !== whole.h;
  // The picture with the space of an exact size goes inside the frame. `at` is the picture alone, counted from there.
  const pane = framed ? { x: Math.round(inset.x * kx), y: Math.round(inset.y * ky), w: Math.max(1, Math.round(whole.w * kx)), h: Math.max(1, Math.round(whole.h * ky)) } : { x: 0, y: 0, ...size };
  const at = spaced ? { x: Math.round(space.x * kx), y: Math.round(space.y * ky), w: Math.max(1, Math.round(inner.w * kx)), h: Math.max(1, Math.round(inner.h * ky)) } : { x: 0, y: 0, w: pane.w, h: pane.h };
  const m: Matrix = [f[0] * kx, f[1] * ky, f[2] * kx, f[3] * ky, f[4] * kx, f[5] * ky], within: Matrix = [m[0], m[1], m[2], m[3], m[4] - pane.x, m[5] - pane.y];
  const page = framed ? context(size.w, size.h) : null, edges = { padding: padding * kx, room: room * kx, borders: borders.map((v) => v * kx), corners: corners.map((v) => v * kx) };
  const solid = framed && doc.frame.paddingColor === null ? { ...doc, frame: { ...doc.frame, paddingColor: '#000000' } } : doc; // a video has no clear parts
  const fix = info.hdr && info.ramp ? hdrFilter(info.hdr, info.ramp) : null;
  const effects = colorsAndEffects(doc), more = doc.hide.length + doc.marks.length + doc.stamps.length + doc.text.length > 0 || (doc.subtitles.burn && doc.subtitles.cues.length > 0);
  const base = context(at.w, at.h), top = spaced || ((fix || effects) && (more || framed)) ? context(pane.w, pane.h) : base;
  return (put: (ctx: Ctx) => void, time: number): OffscreenCanvas => {
    base.setTransform(m[0], m[1], m[2], m[3], within[4] - at.x, within[5] - at.y);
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
    if (top === base && !more && !framed) return picture;
    if (at.w < pane.w || at.h < pane.h) {
      if (doc.resize.back === 'blur') drawBackdrop(top, picture, 0, 0, pane.w, pane.h);
      else { top.fillStyle = doc.resize.fill ?? '#000000'; top.fillRect(0, 0, pane.w, pane.h); }
    }
    if (top !== base) top.drawImage(picture, at.x, at.y);
    drawHidden(top, doc, within, time);
    const done = page ? frame(top, solid, edges, page) : top;
    drawOnTop(done, doc, m, w, h, time);
    return done.canvas;
  };
}
