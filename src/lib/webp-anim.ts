// Animated WebP: a RIFF file that holds still WebP pictures, each placed on a canvas for a time.
// The pictures replace what is under them (no blending), so only the changed part of each frame is stored.
import { changedRect, crop } from './animation';
import { concat } from './png';

export interface WebpFrame { webp: Uint8Array; x: number; y: number; w: number; h: number; delay: number }

const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u24 = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255]);
function chunk(id: string, body: Uint8Array) {
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, body.length, true);
  return concat([text(id), size, body, new Uint8Array(body.length & 1)]);
}
/** The picture chunks of a still WebP: its pixels, and its transparency if stored apart. */
function pictureChunks(webp: Uint8Array) {
  const view = new DataView(webp.buffer, webp.byteOffset, webp.length), out: Uint8Array[] = [];
  for (let at = 12; at + 8 <= webp.length; ) {
    const size = view.getUint32(at + 4, true), end = at + 8 + size + (size & 1), id = String.fromCharCode(...webp.subarray(at, at + 4));
    if (end > webp.length + 1) break;
    if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') out.push(webp.subarray(at, Math.min(end, webp.length)));
    at = end;
  }
  if (!out.length) throw new Error('A frame could not be written as WebP.');
  return concat(out);
}

/** `loops` is how many times it plays, or 0 for without end. `alpha` says whether any frame has transparency. */
export function muxWebp(frames: WebpFrame[], width: number, height: number, loops: number, alpha: boolean): Uint8Array<ArrayBuffer> {
  if (width > 16383 || height > 16383) throw new Error('WebP can’t be larger than 16383 pixels.');
  const head = concat([new Uint8Array([alpha ? 0x12 : 0x02, 0, 0, 0]), u24(width - 1), u24(height - 1)]);
  const body = concat([text('WEBP'), chunk('VP8X', head), chunk('ANIM', new Uint8Array([0, 0, 0, 0, loops & 255, (loops >> 8) & 255])),
    ...frames.map((f) => chunk('ANMF', concat([u24(f.x / 2), u24(f.y / 2), u24(f.w - 1), u24(f.h - 1), u24(Math.min(0xffffff, Math.round(f.delay))), new Uint8Array([2]), pictureChunks(f.webp)])))]);
  return chunk('RIFF', body);
}

export type StillEncoder = (data: Uint8ClampedArray<ArrayBuffer>, width: number, height: number) => Promise<Uint8Array>;

/** Takes frames one at a time, so that they need not all be held at once. */
export function webpWriter(width: number, height: number, encode: StillEncoder) {
  const frames: WebpFrame[] = [];
  let before: Uint8ClampedArray | null = null, alpha = false;
  return {
    async add(data: Uint8ClampedArray, delay: number) {
      // A frame that changes nothing still has to be there, so it rewrites one pixel.
      const rect = before ? changedRect(before, data, width, height) ?? { x: 0, y: 0, w: 1, h: 1 } : { x: 0, y: 0, w: width, h: height };
      const part = crop(data, width, rect);
      for (let i = 3; !alpha && i < part.length; i += 4) if (part[i] < 255) alpha = true;
      before = data.slice();
      frames.push({ webp: await encode(part, rect.w, rect.h), ...rect, delay });
    },
    finish: (loops: number) => muxWebp(frames, width, height, loops, alpha),
    get count() { return frames.length; },
  };
}
