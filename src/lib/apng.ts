// Animated PNG: an ordinary PNG with more pictures after the first. Readers that know nothing of it show the first.
import { zlibSync } from 'fflate';
import { changedRect, crop, type Raw, type Rect } from './animation';
import { concat, pngChunk } from './png';
import { mapColors, quantize } from './quantize';

export interface ApngOptions {
  /** How many times it plays, or 0 for without end. */
  loops?: number;
  /** A palette of at most this many colors for all frames. Without it, every pixel is exact. */
  colors?: number;
}

const word = (...n: number[]) => {
  const out = new Uint8Array(n.length * 4), view = new DataView(out.buffer);
  n.forEach((v, i) => view.setUint32(i * 4, v));
  return out;
};
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
/** Puts a filter byte before each row. With `adapt`, each row takes the filter that leaves the smallest numbers. */
function filtered(rows: Uint8Array, line: number, step: number, adapt: boolean) {
  const height = rows.length / line, out = new Uint8Array((line + 1) * height), tries = [0, 1, 2, 4].map(() => new Uint8Array(line));
  for (let y = 0; y < height; y++) {
    const row = rows.subarray(y * line, (y + 1) * line);
    let best = 0;
    if (adapt) {
      let least = Infinity;
      for (const [n, kind] of [0, 1, 2, 4].entries()) {
        const t = tries[n];
        let sum = 0;
        for (let i = 0; i < line && sum < least; i++) {
          const left = i >= step ? row[i - step] : 0, up = y ? rows[(y - 1) * line + i] : 0, corner = y && i >= step ? rows[(y - 1) * line + i - step] : 0;
          t[i] = row[i] - (kind === 0 ? 0 : kind === 1 ? left : kind === 2 ? up : paeth(left, up, corner));
          sum += t[i] < 128 ? t[i] : 256 - t[i];
        }
        if (sum < least) { least = sum; best = n; }
      }
    }
    out[y * (line + 1)] = [0, 1, 2, 4][best];
    out.set(adapt ? tries[best] : row, y * (line + 1) + 1);
  }
  return out;
}

/** Takes frames one at a time. `alpha` says whether any of them has transparency. */
export function apngWriter(width: number, height: number, { alpha = true, palette }: { alpha?: boolean; palette?: Uint8Array }) {
  const frames: { rect: Rect; delay: number; data: Uint8Array }[] = [], step = palette ? 1 : alpha ? 4 : 3;
  let before: Uint8ClampedArray | null = null;
  return {
    add(data: Uint8ClampedArray, delay: number) {
      const rect = before ? changedRect(before, data, width, height) ?? { x: 0, y: 0, w: 1, h: 1 } : { x: 0, y: 0, w: width, h: height };
      before = data.slice();
      const part = crop(data, width, rect);
      let rows: Uint8Array;
      if (palette) rows = mapColors(part, rect.w, rect.h, palette);
      else if (alpha) rows = new Uint8Array(part.buffer);
      else {
        rows = new Uint8Array(rect.w * rect.h * 3);
        for (let i = 0, j = 0; i < part.length; i += 4, j += 3) rows.set(part.subarray(i, i + 3), j);
      }
      frames.push({ rect, delay, data: zlibSync(filtered(rows, rect.w * step, step, !palette), { level: rows.length > 4e6 ? 6 : 9 }) });
    },
    finish(loops: number): Uint8Array<ArrayBuffer> {
      const head = concat([word(width, height), new Uint8Array([8, palette ? 3 : alpha ? 6 : 2, 0, 0, 0])]);
      const out = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', head), pngChunk('acTL', word(frames.length, loops))];
      if (palette) {
        const n = palette.length / 4, rgb = new Uint8Array(n * 3), a = new Uint8Array(n);
        for (let i = 0; i < n; i++) { rgb.set(palette.subarray(i * 4, i * 4 + 3), i * 3); a[i] = palette[i * 4 + 3]; }
        out.push(pngChunk('PLTE', rgb));
        if (a.some((v) => v < 255)) out.push(pngChunk('tRNS', a));
      }
      let n = 0;
      frames.forEach(({ rect, delay, data }, i) => {
        // The time is a fraction of a second. Then: leave the frame in place, and replace what is under the next one.
        const ms = Math.min(65535, Math.max(1, Math.round(delay))), time = new Uint8Array([ms >> 8, ms & 255, 1000 >> 8, 1000 & 255, 0, 0]);
        out.push(pngChunk('fcTL', concat([word(n++, rect.w, rect.h, rect.x, rect.y), time])));
        out.push(i ? pngChunk('fdAT', concat([word(n++), data])) : pngChunk('IDAT', data));
      });
      out.push(pngChunk('IEND', new Uint8Array()));
      return concat(out);
    },
  };
}

export function encodeApng(frames: Raw[], width: number, height: number, { loops = 0, colors }: ApngOptions): Uint8Array<ArrayBuffer> {
  let alpha = false;
  for (const { data } of frames) for (let i = 3; !alpha && i < data.length; i += 4) if (data[i] < 255) alpha = true;
  let palette: Uint8Array | undefined;
  if (colors) {
    // Chosen from all frames together, or from an even share of their pixels when there are very many.
    const total = frames.length * width * height, each = Math.max(1, Math.ceil(total / 2e6)), sample = new Uint8ClampedArray(Math.ceil(total / each) * 4);
    let at = 0, seen = 0, clear = false;
    for (const { data } of frames) for (let i = 0; i < data.length; i += 4, seen++) {
      if (data[i + 3] === 0) clear = true;
      else if (seen % each === 0) { sample.set(data.subarray(i, i + 4), at); at += 4; }
    }
    const most = Math.max(2, Math.min(256, colors)) - (clear ? 1 : 0);
    palette = quantize(sample.subarray(0, at), at / 4, at ? 1 : 0, most, 0).palette;
    if (clear) palette = concat([palette, new Uint8Array(4)]);
  }
  const writer = apngWriter(width, height, { alpha, palette });
  for (const f of frames) writer.add(f.data, f.delay);
  return writer.finish(loops);
}
