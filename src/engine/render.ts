import { areaMask, mixByMask, shade, type Area, type Target } from '../lib/area';
import { backgroundBlur, denoise, motionBlur, spinBlur, zoomBlur } from '../lib/blurs';
import { defaultDoc, showsAt, type Doc, type HideBox, type Mark, type Picture, type Stamp, type TextItem } from '../lib/doc';
import * as fx from '../lib/effects';
import { apply, matrix, type Matrix } from '../lib/geometry';
import { finalShape, fullMatrix, layout } from '../lib/layout';
import { arrange, type JoinOptions } from '../lib/join';
import { markPath } from '../lib/marks';
import { outline } from '../lib/outline';
import { presetAdjust } from '../lib/presets';
import { nearest, resample } from '../lib/resample';
import { plainText, wrapText, type Subtitles } from '../lib/subtitles';
import { layoutText } from '../lib/textlayout';
import { useFont } from './fontfile';
import { editedSource } from './source-edits';
import type { Still } from './protocol';

type Ctx = OffscreenCanvasRenderingContext2D;

function canvas(w: number, h: number): Ctx {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error(`This browser can't handle an image of ${w} x ${h} pixels.`);
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

const scaled = (p: { x: number; y: number }, k: number): [number, number] => [p.x * k, p.y * k];

/**
 * Applies every edit. The order is fixed: shape, upscale, resize, transparency, colour, effects, space for an exact
 * size, hidden areas, frame, drawings, pictures, text. With `maxSide`, everything is drawn smaller for a quick preview,
 * and with `mark`, what lies outside that area is darkened, to show it.
 */
export function render({ bitmap: source, place }: Pick<Still, 'bitmap' | 'place'>, doc: Doc, maxSide = Infinity, mark: Area | null = null): Ctx {
  // Edits are in the original's pixels. An upscaled source has `grow` of its own for each of those.
  const { x, y, scale: grow, w: W, h: H } = place ?? { x: 0, y: 0, scale: 1, w: source.width, h: source.height };
  const full = layout(doc, W, H), cw = full.crop.w * grow, ch = full.crop.h * grow;
  const k = Math.min(1, maxSide / Math.max(full.picture.w, full.picture.h));
  const w = Math.max(1, Math.round(full.inner.w * k)), h = Math.max(1, Math.round(full.inner.h * k));
  const o = matrix(finalShape(doc, W, H), W, H), m: Matrix = [o[0], o[1], o[2], o[3], ...scaled(apply(o, x, y), grow)];

  // Perspective and the like are worked into the source first, only as finely as it will be shown.
  const from = editedSource(source, doc, place, k < 1 ? Math.min(1, Math.max(w / cw, h / ch)) : 1);
  let ctx: Ctx;
  if (k === 1 && (w !== cw || h !== ch)) { // the real file, resized here
    const big = canvas(cw, ch);
    big.setTransform(...m);
    big.drawImage(from, 0, 0, source.width, source.height);
    const small = (doc.resize.sharp ? nearest : resample)(big.getImageData(0, 0, cw, ch).data, cw, ch, w, h);
    ctx = canvas(w, h);
    ctx.putImageData(new ImageData(small as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  } else {
    ctx = canvas(w, h);
    const sx = w / cw, sy = h / ch;
    ctx.imageSmoothingEnabled = !doc.resize.sharp && (doc.shape.angle !== 0 || sx !== 1 || sy !== 1);
    ctx.setTransform(m[0] * sx, m[1] * sy, m[2] * sx, m[3] * sy, m[4] * sx, m[5] * sy);
    ctx.drawImage(from, 0, 0, source.width, source.height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }

  // The original's pixels to these, for a selected area.
  const to = matrix(finalShape(doc, W, H), W, H), tx = w / full.crop.w, ty = h / full.crop.h;
  pixels(ctx, doc, w, h, { w, h, m: [to[0] * tx, to[1] * ty, to[2] * tx, to[3] * ty, to[4] * tx, to[5] * ty], short: Math.min(W, H) }, mark);
  if (doc.shape.circle) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  backdrop(ctx, doc.transparency);
  if (full.inner !== full.picture) {
    const wide = canvas(Math.max(w, Math.round(full.picture.w * k)), Math.max(h, Math.round(full.picture.h * k))), fill = doc.resize.fill ?? doc.transparency.fill;
    if (doc.resize.back === 'blur') drawBackdrop(wide, ctx.canvas, 0, 0, wide.canvas.width, wide.canvas.height);
    else if (fill) { wide.fillStyle = fill; wide.fillRect(0, 0, wide.canvas.width, wide.canvas.height); }
    wide.drawImage(ctx.canvas, Math.round(full.space.x * k), Math.round(full.space.y * k));
    ctx = wide;
  }
  if (doc.hide.length) {
    const f = fullMatrix({ ...doc, frame: defaultDoc.frame }, W, H);
    const s = [f[0] * k, f[1] * k, f[2] * k, f[3] * k, f[4] * k, f[5] * k] as Matrix;
    drawHidden(ctx, doc, s);
  }
  const scale = (v: number) => v * k;
  if (full.padding || full.room || full.borders.some(Boolean) || full.corners.some(Boolean)) {
    ctx = frame(ctx, doc, {
      padding: scale(full.padding), room: scale(full.room), borders: full.borders.map(scale),
      corners: doc.shape.circle ? full.corners.map(() => Math.max(w, h)) : full.corners.map(scale), // a frame follows the circle
    });
  }
  drawOnTop(ctx, doc, fullMatrix(doc, W, H).map((v) => v * k) as Matrix, W, H);
  return ctx;
}

/** Fills a space with a blurred copy of a picture. Made from a tiny one, which costs little enough for every frame of a video. */
export function drawBackdrop(ctx: Ctx, from: OffscreenCanvas, x: number, y: number, w: number, h: number) {
  const k = 40 / Math.min(from.width, from.height), sw = Math.max(1, Math.round(from.width * k)), sh = Math.max(1, Math.round(from.height * k));
  if (small?.canvas.width !== sw || small.canvas.height !== sh) small = canvas(sw, sh);
  small.clearRect(0, 0, sw, sh);
  small.drawImage(from, 0, 0, sw, sh);
  small.putImageData(new ImageData(fx.blur(small.getImageData(0, 0, sw, sh).data as Uint8ClampedArray, sw, sh, 1) as Uint8ClampedArray<ArrayBuffer>, sw, sh), 0, 0);
  const grow = Math.max(w / sw, h / sh) * 1.06, dw = sw * grow, dh = sh * grow; // a little larger, so its soft edges stay outside
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(small.canvas, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}
let small: Ctx | null = null;
/** Puts the chosen color, gradient or picture behind everything, where the image is clear. */
function backdrop(ctx: Ctx, { fill, fillTo, across, backdrop: picture }: Doc['transparency']) {
  if (!fill && !picture) return;
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  if (picture) {
    // Large enough to cover, and centred.
    const k = Math.max(w / picture.width, h / picture.height);
    ctx.drawImage(pictureCanvas(picture), (w - picture.width * k) / 2, (h - picture.height * k) / 2, picture.width * k, picture.height * k);
  } else {
    if (fillTo) {
      const g = ctx.createLinearGradient(0, 0, across ? w : 0, across ? 0 : h);
      g.addColorStop(0, fill!);
      g.addColorStop(1, fillTo);
      ctx.fillStyle = g;
    } else ctx.fillStyle = fill!;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/** Covers the hidden areas. `m` turns the original's pixels into those of `ctx`, and `time` is for videos. */
export function drawHidden(ctx: Ctx, doc: Doc, m: Matrix, time: number | null = null) {
  for (const box of doc.hide) if (showsAt(box, time)) hide(ctx, box, m);
}
/** Draws everything that lies on the finished picture. W and H are the original's size. */
export function drawOnTop(ctx: Ctx, doc: Doc, m: Matrix, W: number, H: number, time: number | null = null) {
  for (const mark of doc.marks) if (showsAt(mark, time)) draw(ctx, mark, m, W, H);
  for (const s of doc.stamps) if (showsAt(s, time)) stamp(ctx, s);
  for (const item of doc.text) if (showsAt(item, time)) text(ctx, item);
  if (time !== null && doc.subtitles.burn) subtitles(ctx, doc.subtitles, time);
}

function pixels(ctx: Ctx, doc: Doc, w: number, h: number, place: Target, mark: Area | null) {
  const e = doc.effects, a = doc.adjust, t = doc.transparency, short = Math.min(w, h);
  const preset = presetAdjust(e), smeared = doc.smear.kind !== 'none' && doc.smear.amount > 0, behind = doc.bokeh.amount > 0 && doc.bokeh.keep;
  const idle = Object.values(a).every((v) => v === 0) && Object.values(doc.curves).every(fx.isStraight) && e.look === 'none' && !e.blur && !e.sharpen && !e.pixelate
    && !e.noise && !e.vignette && !e.glow && !preset && !t.remove.on && !doc.recolor.on && t.opacity >= 100
    && !smeared && !behind && !doc.denoise;
  if (idle && !mark) return;
  let d = ctx.getImageData(0, 0, w, h).data as Uint8ClampedArray;
  fx.removeColor(d, w, h, t.remove);
  if (t.remove.on && t.remove.soft) fx.softenEdges(d, w, h, Math.max(1, (t.remove.soft / 100) * short * 0.03));
  // A selection is judged by the colors before they change.
  const before = doc.area && !idle ? d.slice() : null;
  const marked = mark && areaMask(mark, { ...place, pixels: d });
  const inside = before && areaMask(doc.area!, { ...place, pixels: before });
  denoise(d, w, h, doc.denoise, Math.max(2, short / 700));
  fx.recolor(d, doc.recolor);
  fx.tone(d, a.highlights, a.shadows);
  fx.adjust(d, a);
  fx.curves(d, doc.curves);
  if (preset) { fx.tone(d, preset.highlights, preset.shadows); fx.adjust(d, preset); }
  const size = fx.sizes(e, short);
  if (e.blur) d = fx.blur(d, w, h, size.blur);
  if (e.glow) d = fx.glow(d, w, h, size.glow, e.glow);
  if (e.sharpen) d = fx.sharpen(d, w, h, size.sharpen, size.amount);
  if (e.pixelate) fx.pixelate(d, w, h, size.pixelate);
  if (e.noise) fx.noise(d, e.noise);
  if (e.vignette) fx.vignette(d, w, h, e.vignette);
  fx.look(d, w, h, e.look, e.level, e);
  if (smeared) d = smear(d, w, h, doc.smear);
  if (before) mixByMask(before, d, inside!);
  // Judged on the picture as it is now, so a similar color means the color seen.
  if (behind) backgroundBlur(d, w, h, areaMask(behind, { ...place, pixels: d }), (doc.bokeh.amount / 100) * short * 0.04);
  fx.opacity(d, t.opacity);
  if (marked) shade(d, marked);
  ctx.putImageData(new ImageData(d as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
}

function smear(d: Uint8ClampedArray, w: number, h: number, { kind, amount, angle, x, y }: Doc['smear']): Uint8ClampedArray {
  if (kind === 'spin') return spinBlur(d, w, h, amount, x, y);
  if (kind === 'zoom') return zoomBlur(d, w, h, amount, x, y);
  motionBlur(d, w, h, (amount / 100) * Math.min(w, h) * 0.12, angle);
  return d;
}

function draw(ctx: Ctx, mark: Mark, m: Matrix, W: number, H: number) {
  const { line, solid, width } = markPath(mark, m, W, H);
  ctx.save();
  if (mark.kind === 'highlighter') ctx.globalCompositeOperation = 'multiply'; // text under it stays readable
  ctx.strokeStyle = ctx.fillStyle = mark.color;
  ctx.lineWidth = width;
  ctx.lineJoin = mark.kind === 'box' ? 'miter' : 'round';
  ctx.lineCap = 'round';
  if (line) ctx.stroke(new Path2D(line));
  if (solid) ctx.fill(new Path2D(solid));
  if (mark.kind === 'step') {
    const [x, y] = mark.points[0], at = apply(m, x, y), [r, g, b] = fx.hexToRgb(mark.color);
    ctx.fillStyle = r * 0.3 + g * 0.6 + b * 0.1 > 160 ? '#000' : '#fff';
    ctx.font = `700 ${width * 3.4}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(mark.n ?? 1), at.x, at.y + width * 0.2);
  }
  ctx.restore();
}

function hide(ctx: Ctx, box: HideBox, m: Matrix) {
  const points = outline(box).map(([x, y]) => apply(m, x, y)), W = ctx.canvas.width, H = ctx.canvas.height;
  const x0 = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x)))), y0 = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y))));
  const x1 = Math.min(W, Math.ceil(Math.max(...points.map((p) => p.x)))), y1 = Math.min(H, Math.ceil(Math.max(...points.map((p) => p.y))));
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  ctx.save();
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  if (box.style === 'solid') {
    ctx.fillStyle = box.color;
    ctx.fill();
  } else {
    // Computed from the covered area alone, so its size sets the strength and nothing sharp remains.
    let d = ctx.getImageData(x0, y0, w, h).data as Uint8ClampedArray;
    const block = Math.max(2, (box.strength / 100) * Math.min(w, h) * 0.5);
    if (box.style === 'pixelate') fx.pixelate(d, w, h, block); else d = fx.blur(d, w, h, block);
    const patch = canvas(w, h);
    patch.putImageData(new ImageData(d as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    ctx.clip();
    ctx.clearRect(x0, y0, w, h);
    ctx.drawImage(patch.canvas, x0, y0);
  }
  ctx.restore();
}

/** Puts a finished picture in its frame. `into` is a canvas to use again, for videos. */
export function frame(inner: Ctx, doc: Doc, size: { padding: number; room: number; borders: number[]; corners: number[] }, into?: Ctx): Ctx {
  const around = Math.round(size.padding) + Math.round(size.room), w = inner.canvas.width, h = inner.canvas.height;
  const [top, right, bottom, left] = size.borders.map(Math.round), outer = { w: w + left + right, h: h + top + bottom };
  const corners = size.corners.map(Math.round), rounded = corners.some(Boolean), bordered = top || right || bottom || left;
  const ctx = into ?? canvas(outer.w + around * 2, outer.h + around * 2);
  if (into) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if ((around || into) && doc.frame.paddingColor) {
    ctx.fillStyle = doc.frame.paddingColor;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  const shape = () => { ctx.beginPath(); ctx.roundRect(around, around, outer.w, outer.h, corners); };
  if (doc.frame.shadow && size.room) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = size.room * 0.7;
    ctx.shadowOffsetY = size.room * 0.25;
    ctx.fillStyle = bordered ? doc.frame.borderColor : '#000';
    shape();
    ctx.fill();
    ctx.restore();
    // Only the shadow stays behind clear parts of the picture.
    if (!bordered) { ctx.save(); shape(); ctx.clip(); ctx.clearRect(around, around, outer.w, outer.h); if (doc.frame.paddingColor) { ctx.fillStyle = doc.frame.paddingColor; ctx.fillRect(around, around, outer.w, outer.h); } ctx.restore(); }
  }
  if (bordered) { ctx.fillStyle = doc.frame.borderColor; shape(); ctx.fill(); }
  ctx.save();
  if (rounded) {
    // The inner corners follow the outer ones, less the thinner of the two borders there.
    const less = [Math.min(top, left), Math.min(top, right), Math.min(bottom, right), Math.min(bottom, left)];
    ctx.beginPath();
    ctx.roundRect(around + left, around + top, w, h, corners.map((r, i) => Math.max(0, r - less[i])));
    ctx.clip();
  }
  ctx.drawImage(inner.canvas, around + left, around + top);
  ctx.restore();
  return ctx;
}

/** A video draws the same picture on every frame, so its canvas is kept. */
const pictures = new WeakMap<Picture, OffscreenCanvas>();
function pictureCanvas(picture: Picture): OffscreenCanvas {
  let p = pictures.get(picture);
  if (!p) {
    const c = canvas(picture.width, picture.height);
    c.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
    pictures.set(picture, p = c.canvas);
  }
  return p;
}
function stamp(ctx: Ctx, s: Stamp) {
  const W = ctx.canvas.width, H = ctx.canvas.height, w = (s.size / 100) * W, h = (w * s.picture.height) / s.picture.width;
  const p = pictureCanvas(s.picture);
  ctx.save();
  ctx.globalAlpha = s.opacity / 100;
  if (s.repeat) {
    const gx = w * 1.5, gy = h + w * 0.5, reach = Math.hypot(W, H) / 2, nx = Math.ceil(reach / gx), ny = Math.ceil(reach / gy);
    ctx.translate(W / 2, H / 2);
    ctx.rotate((s.angle * Math.PI) / 180);
    for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) ctx.drawImage(p, (i + (j % 2 ? 0.5 : 0)) * gx - w / 2, j * gy - h / 2, w, h);
  } else {
    ctx.translate(s.x * W, s.y * H);
    ctx.rotate((s.angle * Math.PI) / 180);
    ctx.drawImage(p, -w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

/** Draws several finished images onto one, or gives one picture per image for an animation. */
export function join(images: Ctx[], o: JoinOptions): Ctx[] {
  const a = arrange(images.map((c) => ({ w: c.canvas.width, h: c.canvas.height })), o), out: Ctx[] = [];
  images.forEach((image, i) => {
    if (o.layout === 'animation' || !i) {
      out.push(canvas(a.w, a.h));
      if (o.background) { out.at(-1)!.fillStyle = o.background; out.at(-1)!.fillRect(0, 0, a.w, a.h); }
    }
    const b = a.boxes[i], { width: w, height: h } = image.canvas;
    let from = image;
    if (b.w !== w || b.h !== h) {
      from = canvas(b.w, b.h);
      from.putImageData(new ImageData(resample(image.getImageData(0, 0, w, h).data as Uint8ClampedArray, w, h, b.w, b.h) as Uint8ClampedArray<ArrayBuffer>, b.w, b.h), 0, 0);
    }
    out.at(-1)!.drawImage(from.canvas, b.x, b.y);
  });
  return out;
}

/** Sets the font on `ctx` and works out where the pieces of this text go. `short` is the image's shorter side. */
export function textBlock(ctx: Ctx | OffscreenCanvasRenderingContext2D, t: TextItem, short: number) {
  if (t.face) useFont(t.face);
  const size = Math.max(4, (t.size / 100) * short), family = t.face ? `"${t.face.family}", sans-serif` : t.font;
  ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? '700 ' : ''}${size}px ${family}`;
  const style = { size, spacing: (size * (t.spacing ?? 0)) / 100, lineHeight: (t.lineHeight ?? 120) / 100, align: t.align ?? 'center', curve: t.curve ?? 0 };
  return { size, ...layoutText(t.text, style, (s) => ctx.measureText(s).width) };
}

function text(ctx: Ctx, t: TextItem) {
  if (!t.text.trim()) return;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.save();
  const { size, glyphs, w, h } = textBlock(ctx, t, Math.min(W, H));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = t.opacity / 100;
  ctx.lineJoin = 'round';
  const [r, g, b] = fx.hexToRgb(t.color);
  ctx.strokeStyle = t.outlineColor ?? (r * 0.3 + g * 0.6 + b * 0.1 > 128 ? '#000' : '#fff');
  ctx.lineWidth = size * 0.14;
  const each = (paint: (s: string) => void) => {
    for (const glyph of glyphs) {
      ctx.save();
      ctx.translate(glyph.x, glyph.y);
      ctx.rotate(glyph.angle);
      paint(glyph.s);
      ctx.restore();
    }
  };
  const draw = (x: number, y: number) => {
    ctx.save();
    ctx.translate(x, y);
    if (t.background) {
      ctx.fillStyle = t.background;
      ctx.beginPath();
      ctx.roundRect(-w / 2 - size * 0.3, -h / 2 - size * 0.1, w + size * 0.6, h + size * 0.2, size * (t.bubble ? 0.5 : 0.15));
      if (t.bubble) { // a tail to the lower left
        const under = h / 2 + size * 0.1;
        ctx.moveTo(-w * 0.2, under - 1);
        ctx.lineTo(-w * 0.2 - size * 0.45, under + size * 0.8);
        ctx.lineTo(-w * 0.2 + size * 0.45, under - 1);
        ctx.closePath();
      }
      ctx.fill();
    }
    // The shadow falls from whatever is lowest, so it is not drawn twice.
    const shade = (on: boolean) => {
      ctx.shadowColor = on && t.shadow ? 'rgba(0, 0, 0, 0.6)' : 'transparent';
      ctx.shadowBlur = size * 0.16;
      ctx.shadowOffsetX = ctx.shadowOffsetY = size * 0.07;
    };
    shade(true);
    ctx.fillStyle = t.color;
    // All outlines first, so none covers the letter before it.
    if (t.outline) { each((s) => ctx.strokeText(s, 0, 0)); shade(false); }
    each((s) => ctx.fillText(s, 0, 0));
    ctx.restore();
  };
  if (t.repeat) {
    const gapX = w + size * 2, gapY = h + size * 1.6, reach = Math.hypot(W, H) / 2;
    ctx.translate(W / 2, H / 2);
    ctx.rotate((t.angle * Math.PI) / 180);
    const nx = Math.ceil(reach / gapX), ny = Math.ceil(reach / gapY);
    for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) draw((i + (j % 2 ? 0.5 : 0)) * gapX, j * gapY);
  } else {
    ctx.translate(t.x * W, t.y * H);
    ctx.rotate((t.angle * Math.PI) / 180);
    draw(0, 0);
  }
  ctx.restore();
}

/** The subtitles of a moment, one block above the other when several overlap. */
function subtitles(ctx: Ctx, { cues, style }: Subtitles, time: number) {
  const now = cues.filter((c) => c.text.trim() && showsAt(c, time));
  if (!now.length) return;
  const W = ctx.canvas.width, H = ctx.canvas.height, size = Math.max(4, (style.size / 100) * Math.min(W, H)), line = size * 1.25;
  ctx.save();
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.18;
  const lines = now.flatMap((c) => wrapText(plainText(c.text), W * 0.9, (s) => ctx.measureText(s).width));
  const top = style.place === 'top' ? H * 0.05 : H * 0.95 - lines.length * line;
  lines.forEach((s, i) => {
    const y = top + (i + 0.5) * line;
    if (style.background === 'box') {
      const w = ctx.measureText(s).width + size * 0.8;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillRect((W - w) / 2, y - line / 2, w, line + 0.5);
    } else {
      ctx.strokeStyle = '#000';
      ctx.strokeText(s, W / 2, y);
    }
    ctx.fillStyle = style.color;
    ctx.fillText(s, W / 2, y);
  });
  ctx.restore();
}
