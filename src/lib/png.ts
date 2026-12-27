import { zlibSync } from 'fflate';

const crcTable = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc(data: Uint8Array) {
  let c = 0xffffffff;
  for (const b of data) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function pngChunk(type: string, body: Uint8Array) {
  const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(body.length + 8, crc(out.subarray(4, body.length + 8)));
  return out;
}
export function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** An 8-bit palette PNG. `palette` is RGBA. OxiPNG packs it tighter afterwards. */
export function encodeIndexedPng(w: number, h: number, palette: Uint8Array, indices: Uint8Array): Uint8Array<ArrayBuffer> {
  const n = palette.length / 4, rgb = new Uint8Array(n * 3), alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) { rgb.set(palette.subarray(i * 4, i * 4 + 3), i * 3); alpha[i] = palette[i * 4 + 3]; }
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, w); view.setUint32(4, h); head[8] = 8; head[9] = 3;
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(indices.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  return concat([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', head), pngChunk('PLTE', rgb),
    ...(alpha.some((a) => a < 255) ? [pngChunk('tRNS', alpha)] : []),
    pngChunk('IDAT', zlibSync(raw, { level: 1 })), pngChunk('IEND', new Uint8Array()),
  ]);
}

export function pngChunks(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.length), out: { type: string; start: number; end: number }[] = [];
  for (let at = 8; at + 12 <= png.length; ) {
    const end = at + 12 + view.getUint32(at);
    if (end > png.length) throw new Error('Damaged PNG');
    out.push({ type: String.fromCharCode(...png.subarray(at + 4, at + 8)), start: at, end });
    at = end;
  }
  return out;
}
