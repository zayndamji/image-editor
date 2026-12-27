import { showsAt, type Doc, type HideBox, type Mark, type Picture, type Stamp, type TextItem } from '../lib/doc';
import * as fx from '../lib/effects';
import { apply, matrix, type Matrix } from '../lib/geometry';
import { corners, finalShape, fullMatrix, layout } from '../lib/layout';
import { arrange, type JoinOptions } from '../lib/join';
import { markPath } from '../lib/marks';
import { resample } from '../lib/resample';
import { plainText, wrapText, type Subtitles } from '../lib/subtitles';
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
 * size, hidden areas, frame, drawings, pictures, text. With `maxSide`, everything is drawn smaller for a quick preview.
 */
export function render({ bitmap: source, place }: Pick<Still, 'bitmap' | 'place'>, doc: Doc, maxSide = Infinity): Ctx {
  // Edits are in the original's pixels. An upscaled source has `grow` of its own for each of those.
  const { x, y, scale: grow, w: W, h: H } = place ?? { x: 0, y: 0, scale: 1, w: source.width, h: source.height };
  const full = layout(doc, W, H), cw = full.crop.w * grow, ch = full.crop.h * grow;
  const k = Math.min(1, maxSide / Math.max(full.picture.w, full.picture.h));
  const w = Math.max(1, Math.round(full.inner.w * k)), h = Math.max(1, Math.round(full.inner.h * k));
  const o = matrix(finalShape(doc, W, H), W, H), m: Matrix = [o[0], o[1], o[2], o[3], ...scaled(apply(o, x, y), grow)];

  let ctx: Ctx;
  if (k === 1 && (w !== cw || h !== ch)) {
    const big = canvas(cw, ch);
    big.setTransform(...m);
    big.drawImage(source, 0, 0);
    const small = resample(big.getImageData(0, 0, cw, ch).data, cw, ch, w, h);
    ctx = canvas(w, h);
    ctx.putImageData(new ImageData(small as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  } else {
    ctx = canvas(w, h);
    const sx = w / cw, sy = h / ch;
    ctx.imageSmoothingEnabled = doc.shape.angle !== 0 || sx !== 1 || sy !== 1;
    ctx.setTransform(m[0] * sx, m[1] * sy, m[2] * sx, m[3] * sy, m[4] * sx, m[5] * sy);
    ctx.drawImage(source, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }

  pixels(ctx, doc, w, h);
  if (doc.transparency.fill) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = doc.transparency.fill;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (full.inner !== full.picture) {
    const wide = canvas(Math.max(w, Math.round(full.picture.w * k)), Math.max(h, Math.round(full.picture.h * k))), fill = doc.resize.fill ?? doc.transparency.fill;
    if (doc.resize.back === 'blur') drawBackdrop(wide, ctx.canvas, 0, 0, wide.canvas.width, wide.canvas.height);
    else if (fill) { wide.fillStyle = fill; wide.fillRect(0, 0, wide.canvas.width, wide.canvas.height); }
    wide.drawImage(ctx.canvas, Math.round(full.space.x * k), Math.round(full.space.y * k));
    ctx = wide;
  }
  if (doc.hide.length) {
    const f = fullMatrix({ ...doc, frame: { ...doc.frame, padding: 0, border: 0 } }, W, H);
    const s = [f[0] * k, f[1] * k, f[2] * k, f[3] * k, f[4] * k, f[5] * k] as Matrix;
    drawHidden(ctx, doc, s);
  }
  if (doc.frame.padding || doc.frame.border || doc.frame.radius) ctx = frame(ctx, doc, full.padding * k, full.border * k, full.radius * k);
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

function pixels(ctx: Ctx, doc: Doc, w: number, h: number) {
  const e = doc.effects, a = doc.adjust, t = doc.transparency, short = Math.min(w, h);
  const idle = Object.values(a).every((v) => v === 0) && Object.values(doc.curves).every(fx.isStraight) && e.look === 'none' && !e.blur && !e.sharpen && !e.pixelate
    && !e.noise && !e.vignette && !t.remove.on && t.opacity >= 100;
  if (idle) return;
  let d = ctx.getImageData(0, 0, w, h).data as Uint8ClampedArray;
  fx.removeColor(d, w, h, t.remove);
  fx.tone(d, a.highlights, a.shadows);
  fx.adjust(d, a);
  fx.curves(d, doc.curves);
  const size = fx.sizes(e, short);
  if (e.blur) d = fx.blur(d, w, h, size.blur);
  if (e.sharpen) d = fx.sharpen(d, w, h, size.sharpen, size.amount);
  if (e.pixelate) fx.pixelate(d, w, h, size.pixelate);
  if (e.noise) fx.noise(d, e.noise);
  if (e.vignette) fx.vignette(d, w, h, e.vignette);
  fx.look(d, w, h, e.look, e.level);
  fx.opacity(d, t.opacity);
  ctx.putImageData(new ImageData(d as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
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
  ctx.restore();
}

function hide(ctx: Ctx, box: HideBox, m: Matrix) {
  const points = corners(m, box), W = ctx.canvas.width, H = ctx.canvas.height;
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

function frame(inner: Ctx, doc: Doc, padding: number, border: number, radius: number): Ctx {
  const p = Math.round(padding), b = Math.round(border), w = inner.canvas.width, h = inner.canvas.height;
  const ctx = canvas(w + (p + b) * 2, h + (p + b) * 2);
  if (p && doc.frame.paddingColor) {
    ctx.fillStyle = doc.frame.paddingColor;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  if (b) {
    ctx.beginPath();
    ctx.roundRect(p, p, w + b * 2, h + b * 2, radius);
    ctx.fillStyle = doc.frame.borderColor;
    ctx.fill();
  }
  if (radius) {
    ctx.beginPath();
    ctx.roundRect(p + b, p + b, w, h, Math.max(0, radius - b));
    ctx.clip();
  }
  ctx.drawImage(inner.canvas, p + b, p + b);
  if (!radius) return ctx;
  const clean = canvas(ctx.canvas.width, ctx.canvas.height); // a context without the clip
  clean.drawImage(ctx.canvas, 0, 0);
  return clean;
}

/** A video draws the same picture on every frame, so its canvas is kept. */
const pictures = new WeakMap<Picture, OffscreenCanvas>();
function stamp(ctx: Ctx, s: Stamp) {
  const W = ctx.canvas.width, H = ctx.canvas.height, w = (s.size / 100) * W, h = (w * s.picture.height) / s.picture.width;
  let p = pictures.get(s.picture);
  if (!p) {
    const c = canvas(s.picture.width, s.picture.height);
    c.putImageData(new ImageData(s.picture.data, s.picture.width, s.picture.height), 0, 0);
    pictures.set(s.picture, p = c.canvas);
  }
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

export function textFont(t: TextItem, height: number) {
  return `${t.bold ? '700 ' : ''}${Math.max(4, (t.size / 100) * height)}px ${t.font}`;
}

function text(ctx: Ctx, t: TextItem) {
  if (!t.text.trim()) return;
  const W = ctx.canvas.width, H = ctx.canvas.height, lines = t.text.split('\n');
  ctx.save();
  ctx.font = textFont(t, Math.min(W, H));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = t.opacity / 100;
  ctx.fillStyle = t.color;
  ctx.lineJoin = 'round';
  const size = parseFloat(ctx.font.match(/([\d.]+)px/)![1]), line = size * 1.2;
  const [r, g, b] = fx.hexToRgb(t.color);
  ctx.strokeStyle = r * 0.3 + g * 0.6 + b * 0.1 > 128 ? '#000' : '#fff';
  ctx.lineWidth = size * 0.14;
  const draw = (x: number, y: number) => lines.forEach((s, i) => {
    const at = y + (i - (lines.length - 1) / 2) * line;
    if (t.outline) ctx.strokeText(s, x, at);
    ctx.fillText(s, x, at);
  });
  if (t.repeat) {
    const gapX = Math.max(...lines.map((s) => ctx.measureText(s).width)) + size * 2, gapY = lines.length * line + size * 1.6;
    const reach = Math.hypot(W, H) / 2;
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
