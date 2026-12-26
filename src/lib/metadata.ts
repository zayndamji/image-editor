import type { Format } from './files';
import { concat, pngChunks } from './png';

// Removes camera details, location, comments and editing history without touching the pixels.
// Colour profiles stay, because removing them changes how the image looks.

function orientation(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.length); // starts at "Exif\0\0"
  const little = v.getUint16(6) === 0x4949, ifd = 6 + v.getUint32(10, little);
  for (let i = 0, n = v.getUint16(ifd, little); i < n; i++) {
    const at = ifd + 2 + i * 12;
    if (v.getUint16(at, little) === 0x0112) return v.getUint16(at + 8, little);
  }
  return 1;
}

const isExif = (b: Uint8Array) => b.length > 14 && String.fromCharCode(...b.subarray(0, 4)) === 'Exif';

function stripJpeg(b: Uint8Array) {
  const parts = [b.subarray(0, 2)];
  let turn = 1, at = 2;
  for (;;) {
    if (b[at] !== 0xff || at + 4 > b.length) throw new Error('Damaged JPEG');
    const marker = b[at + 1], end = at + 2 + ((b[at + 2] << 8) | b[at + 3]);
    if (marker === 0xda) break; // pixels from here on
    if (end > b.length) throw new Error('Damaged JPEG');
    const body = b.subarray(at + 4, end);
    if (marker === 0xe1 && isExif(body)) { try { turn = orientation(body); } catch { /* unreadable, so drop it */ } }
    const drop = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee);
    if (!drop) parts.push(b.subarray(at, end));
    at = end;
  }
  if (turn > 1 && turn <= 8) {
    parts.splice(1, 0, new Uint8Array([0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8,
      0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]));
  }
  return concat([...parts, b.subarray(at)]);
}

function stripPng(b: Uint8Array) {
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);
  return concat([b.subarray(0, 8), ...pngChunks(b).filter((c) => !drop.has(c.type)).map((c) => b.subarray(c.start, c.end))]);
}

function stripWebp(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), parts = [b.slice(0, 12)];
  for (let at = 12; at + 8 <= b.length; ) {
    const size = v.getUint32(at + 4, true), end = at + 8 + size + (size & 1);
    if (end > b.length) throw new Error('Damaged WebP');
    const id = String.fromCharCode(...b.subarray(at, at + 4));
    if (id !== 'EXIF' && id !== 'XMP ') {
      const part = b.slice(at, end);
      if (id === 'VP8X') part[8] &= ~0x0c;
      parts.push(part);
    }
    at = end;
  }
  const out = concat(parts);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}

export const canStrip = (f: Format) => f === 'jpeg' || f === 'png' || f === 'webp';

export function stripMetadata(b: Uint8Array, format: Format): Uint8Array {
  try {
    return format === 'jpeg' ? stripJpeg(b) : format === 'png' ? stripPng(b) : format === 'webp' ? stripWebp(b) : b;
  } catch {
    return b;
  }
}
