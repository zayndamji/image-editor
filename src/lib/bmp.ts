import { concat } from './png';

/** A 24-bit BMP, which everything can open. Expects opaque pixels. */
export function encodeBmp(data: Uint8ClampedArray, w: number, h: number): Uint8Array<ArrayBuffer> {
  const row = (w * 3 + 3) & ~3, out = new Uint8Array(54 + row * h), v = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d;
  v.setUint32(2, out.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
  v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true);
  v.setUint32(34, row * h, true); v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) for (let x = 0, p = (h - 1 - y) * w * 4, o = 54 + y * row; x < w; x++, p += 4, o += 3) {
    out[o] = data[p + 2]; out[o + 1] = data[p + 1]; out[o + 2] = data[p];
  }
  return out;
}

export function encodeIco(icons: { size: number; png: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const head = new Uint8Array(6 + icons.length * 16), v = new DataView(head.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, icons.length, true);
  let at = head.length;
  icons.forEach(({ size, png }, i) => {
    const o = 6 + i * 16;
    head[o] = head[o + 1] = size & 255; // 0 means 256
    v.setUint16(o + 4, 1, true); v.setUint16(o + 6, 32, true);
    v.setUint32(o + 8, png.length, true); v.setUint32(o + 12, at, true);
    at += png.length;
  });
  return concat([head, ...icons.map((i) => i.png)]);
}
