import { blur } from './effects';

// Blurs along a line, around a point and behind a subject, and noise reduction. All on RGBA bytes.

type Data = Uint8ClampedArray;

const solid = (d: Data) => { for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return false; return true; };
/** Weighs colors by how solid they are, so clear pixels add no color when averaged. */
function premultiply(d: Data) { for (let i = 0; i < d.length; i += 4) { const k = d[i + 3] / 255; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } }
function unpremultiply(d: Data) { for (let i = 0; i < d.length; i += 4) { const k = d[i + 3] ? 255 / d[i + 3] : 0; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } }

/**
 * Averages each pixel with those up to half of `length` to each side, at `angle` degrees. It walks every slanted line of
 * pixels once with a running sum, so a long blur costs no more than a short one. In place.
 */
export function motionBlur(d: Data, w: number, h: number, length: number, angle: number): void {
  const t = (angle * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), flat = Math.abs(c) >= Math.abs(s);
  const slope = flat ? s / c : c / s, half = Math.round((length * Math.abs(flat ? c : s)) / 2);
  if (half < 1) return;
  const clear = !solid(d);
  if (clear) premultiply(d);
  const along = flat ? w : h, across = flat ? h : w, step = flat ? 1 : w, side = flat ? w : 1;
  const shift = Int32Array.from({ length: along }, (_, i) => Math.round(i * slope)), most = Math.abs(shift[along - 1]);
  const line = new Uint32Array(along), at = new Int32Array(along), pixels = new Uint32Array(d.buffer, d.byteOffset, w * h), n = half * 2 + 1;
  for (let start = -most; start < across + most; start++) {
    let count = 0;
    for (let i = 0; i < along; i++) {
      const j = start + shift[i];
      if (j < 0 || j >= across) continue;
      at[count] = i * step + j * side;
      line[count] = pixels[at[count]];
      count++;
    }
    if (!count) continue;
    let r = 0, g = 0, b = 0, a = 0;
    const add = (i: number, sign: number) => {
      const p = line[i < 0 ? 0 : i >= count ? count - 1 : i];
      r += sign * (p & 255); g += sign * ((p >>> 8) & 255); b += sign * ((p >>> 16) & 255); a += sign * (p >>> 24);
    };
    for (let i = -half; i <= half; i++) add(i, 1);
    for (let i = 0; i < count; i++) {
      const o = at[i] * 4;
      d[o] = r / n; d[o + 1] = g / n; d[o + 2] = b / n; d[o + 3] = a / n;
      add(i + half + 1, 1);
      add(i - half, -1);
    }
  }
  if (clear) unpremultiply(d);
}

/**
 * The average of many turned or scaled copies. Each pass averages two copies, one each way, at half the step of the pass
 * before, so `n` passes make 2 to the n copies. `matrix` gives the copy for part `f` of the whole spread.
 */
function smear(d: Data, w: number, h: number, cx: number, cy: number, widest: number, matrix: (f: number) => [number, number, number, number]): Data {
  const passes = Math.min(9, Math.ceil(Math.log2(widest + 1)));
  if (widest < 1) return d;
  const clear = !solid(d);
  if (clear) premultiply(d);
  let from: Uint32Array = new Uint32Array(d.buffer, d.byteOffset, w * h), to: Uint32Array = new Uint32Array(w * h);
  for (let k = 0; k < passes; k++) {
    const [a, b, c, e] = matrix(2 ** -(k + 2)), [f, g, i, j] = matrix(-(2 ** -(k + 2))), up = k % 2;
    for (let y = 0, p = 0; y < h; y++) {
      const v = y + 0.5 - cy;
      let u = 0.5 - cx;
      for (let x = 0; x < w; x++, p++, u++) {
        let x0 = (cx + a * u + c * v) | 0, y0 = (cy + b * u + e * v) | 0, x1 = (cx + f * u + i * v) | 0, y1 = (cy + g * u + j * v) | 0;
        x0 = x0 < 0 ? 0 : x0 >= w ? w - 1 : x0; y0 = y0 < 0 ? 0 : y0 >= h ? h - 1 : y0;
        x1 = x1 < 0 ? 0 : x1 >= w ? w - 1 : x1; y1 = y1 < 0 ? 0 : y1 >= h ? h - 1 : y1;
        const m = from[y0 * w + x0], n = from[y1 * w + x1];
        // Four channels averaged at once. Rounding down and up in turn keeps the brightness.
        to[p] = up ? (m | n) - (((m ^ n) & 0xfefefefe) >>> 1) : (m & n) + (((m ^ n) & 0xfefefefe) >>> 1);
      }
    }
    [from, to] = [to, from];
  }
  if (passes % 2) new Uint32Array(d.buffer, d.byteOffset, w * h).set(from);
  if (clear) unpremultiply(d);
  return d;
}
const farthest = (w: number, h: number, cx: number, cy: number) => Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));

/** Turned around a point, given as fractions of the picture. At 100 the turn is 16 degrees. */
export function spinBlur(d: Data, w: number, h: number, amount: number, x: number, y: number): Data {
  const angle = ((amount / 100) * 16 * Math.PI) / 180, cx = x * w, cy = y * h;
  return smear(d, w, h, cx, cy, angle * farthest(w, h, cx, cy), (f) => [Math.cos(f * angle), Math.sin(f * angle), -Math.sin(f * angle), Math.cos(f * angle)]);
}
/** Rushing towards or away from a point. At 100 the copies differ in size by a quarter. */
export function zoomBlur(d: Data, w: number, h: number, amount: number, x: number, y: number): Data {
  const spread = (amount / 100) * 0.25, cx = x * w, cy = y * h;
  return smear(d, w, h, cx, cy, spread * farthest(w, h, cx, cy), (f) => [Math.exp(f * spread), 0, 0, Math.exp(f * spread)]);
}

/**
 * Blurs what `keep` does not cover, in place. The kept part adds no color to the blur, so it leaves no halo around
 * itself. A wide blur is made on a smaller copy, which looks the same and costs far less.
 */
export function backgroundBlur(d: Data, w: number, h: number, keep: Uint8Array, radius: number): void {
  if (radius < 1) return;
  const f = Math.max(1, Math.floor(radius / 6)), sw = Math.ceil(w / f), sh = Math.ceil(h / f), small = new Uint8ClampedArray(sw * sh * 4);
  for (let sy = 0; sy < sh; sy++) for (let sx = 0; sx < sw; sx++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = sy * f; y < Math.min(h, sy * f + f); y++) for (let x = sx * f; x < Math.min(w, sx * f + f); x++, n++) {
      const p = y * w + x, i = p * 4, k = (d[i + 3] * (255 - keep[p])) / 255;
      r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; a += k;
    }
    if (a) small.set([r / a, g / a, b / a, a / n], (sy * sw + sx) * 4);
  }
  const soft = blur(small, sw, sh, radius / f);
  for (let y = 0, p = 0; y < h; y++) {
    const v = Math.min(sh - 1, Math.max(0, (y + 0.5) / f - 0.5)), y0 = v | 0, y1 = Math.min(sh - 1, y0 + 1), ty = v - y0;
    for (let x = 0; x < w; x++, p++) {
      const k = keep[p] / 255;
      if (k === 1) continue;
      const u = Math.min(sw - 1, Math.max(0, (x + 0.5) / f - 0.5)), x0 = u | 0, x1 = Math.min(sw - 1, x0 + 1), tx = u - x0;
      const a = (y0 * sw + x0) * 4, b = (y0 * sw + x1) * 4, c = (y1 * sw + x0) * 4, e = (y1 * sw + x1) * 4;
      const wa = (1 - tx) * (1 - ty) * soft[a + 3], wb = tx * (1 - ty) * soft[b + 3], wc = (1 - tx) * ty * soft[c + 3], we = tx * ty * soft[e + 3], all = wa + wb + wc + we;
      if (!all) continue;
      const i = p * 4;
      for (let q = 0; q < 3; q++) d[i + q] = d[i + q] * k + ((soft[a + q] * wa + soft[b + q] * wb + soft[c + q] * wc + soft[e + q] * we) / all) * (1 - k);
    }
  }
}

/** Means over squares of side 2r + 1, with the edges repeated. */
function boxMean(from: Float32Array, to: Float32Array, spare: Float32Array, w: number, h: number, r: number) {
  const n = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    const at = y * w;
    let sum = from[at] * r;
    for (let i = 0; i <= r; i++) sum += from[at + Math.min(w - 1, i)];
    for (let x = 0; x < w; x++) {
      spare[at + x] = sum / n;
      sum += from[at + Math.min(w - 1, x + r + 1)] - from[at + Math.max(0, x - r)];
    }
  }
  const sum = new Float64Array(w);
  for (let x = 0; x < w; x++) { sum[x] = spare[x] * r; for (let i = 0; i <= r; i++) sum[x] += spare[Math.min(h - 1, i) * w + x]; }
  for (let y = 0; y < h; y++) {
    const next = Math.min(h - 1, y + r + 1) * w, last = Math.max(0, y - r) * w, at = y * w;
    for (let x = 0; x < w; x++) { to[at + x] = sum[x] / n; sum[x] += spare[next + x] - spare[last + x]; }
  }
}

/**
 * Noise reduction without AI: a guided filter (He, Sun and Tang). Where a neighbourhood varies little, as noise does, it
 * is averaged, and where it varies much, as at an edge, it is left alone. Brightness and color are cleaned apart, color
 * over twice the distance. `strength` is 0 to 100. In place, in strips so that memory stays small.
 */
export function denoise(d: Data, w: number, h: number, strength: number, radius: number): void {
  if (!strength) return;
  const r = Math.max(1, Math.round(radius)), strip = 256, margin = r * 4;
  // With a wide radius the averages are taken from every other pixel, which looks the same (He and Sun's fast version).
  const f = r >= 4 ? 2 : 1, rows = Math.min(h, strip + margin * 2), sw = Math.ceil(w / f);
  const planes = [new Float32Array(w * rows), new Float32Array(w * rows), new Float32Array(w * rows)];
  const [small, square, mean, meanSquare, a, b, spare] = Array.from({ length: 7 }, () => new Float32Array(sw * Math.ceil(rows / f)));
  // Rows above a strip are already cleaned when it is read, so the few needed are kept from before.
  let before = new Uint8ClampedArray(0);
  for (let top = 0; top < h; top += strip) {
    const from = Math.max(0, top - margin), to = Math.min(h, top + strip + margin), high = to - from, end = Math.min(h, top + strip), sh = Math.ceil(high / f);
    for (let y = from; y < to; y++) {
      const src = y < top ? before : d, base = y < top ? (y - from) * w : y * w;
      for (let x = 0, p = (y - from) * w; x < w; x++, p++) {
        const i = (base + x) * 4, R = src[i], G = src[i + 1], B = src[i + 2], Y = 0.299 * R + 0.587 * G + 0.114 * B;
        planes[0][p] = Y; planes[1][p] = B - Y; planes[2][p] = R - Y;
      }
    }
    before = d.slice(Math.max(0, end - margin) * w * 4, end * w * 4);
    planes.forEach((plane, c) => {
      const size = sw * sh, eps = ((strength / 100) * (c ? 36 : 24)) ** 2, by = Math.max(1, Math.round((c ? r * 2 : r) / f));
      const [I, II, m, s, ka, kb, sp] = [small, square, mean, meanSquare, a, b, spare].map((v) => v.subarray(0, size));
      for (let y = 0, p = 0; y < sh; y++) for (let x = 0; x < sw; x++, p++) { const v = plane[y * f * w + x * f]; I[p] = v; II[p] = v * v; }
      boxMean(I, m, sp, sw, sh, by);
      boxMean(II, s, sp, sw, sh, by);
      for (let p = 0; p < size; p++) { const v = Math.max(0, s[p] - m[p] * m[p]), k = v / (v + eps); ka[p] = k; kb[p] = m[p] * (1 - k); }
      boxMean(ka, m, sp, sw, sh, by);
      boxMean(kb, s, sp, sw, sh, by);
      for (let y = top - from; y < end - from; y++) {
        const at = ((y / f) | 0) * sw;
        for (let x = 0, p = y * w; x < w; x++, p++) { const q = at + ((x / f) | 0); plane[p] = m[q] * plane[p] + s[q]; }
      }
    });
    for (let y = top; y < end; y++) for (let x = 0, p = (y - from) * w, i = y * w * 4; x < w; x++, p++, i += 4) {
      const Y = planes[0][p], B = planes[1][p] + Y, R = planes[2][p] + Y;
      d[i] = R; d[i + 1] = (Y - 0.299 * R - 0.114 * B) / 0.587; d[i + 2] = B;
    }
  }
}
