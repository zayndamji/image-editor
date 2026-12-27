/**
 * Finds the JPEG picture that cameras put inside their RAW files (CR2, NEF, ARW and DNG are TIFF files; CR3 is
 * like an MP4). This is the camera's own rendering, not the sensor data. Only the parts needed are read.
 */
export interface Preview { jpeg: Blob; w: number; h: number; orientation: number }

interface Found { from: number; length: number }

async function part(file: Blob, from: number, length: number): Promise<DataView | null> {
  if (!(from >= 0 && from < file.size && length > 0)) return null;
  return new DataView(await file.slice(from, from + length).arrayBuffer());
}
const ascii = (v: DataView, at: number, n: number) => String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + at, n));

/** The size of an ordinary JPEG, or null. Lossless ones hold sensor data, which browsers can't show. */
async function jpegSize(file: Blob, from: number, length: number): Promise<{ w: number; h: number; exif: boolean } | null> {
  let at = from + 2, exif = false;
  const start = await part(file, from, 2), end = from + length;
  if (!start || start.byteLength < 2 || start.getUint16(0) !== 0xffd8 || end > file.size) return null;
  for (let i = 0; i < 200 && at + 4 <= end; i++) {
    const v = await part(file, at, 40);
    if (!v || v.byteLength < 4 || v.getUint8(0) !== 0xff) return null;
    const marker = v.getUint8(1);
    if (marker === 0xff) { at++; continue; }
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) return v.byteLength >= 9 && v.getUint16(5) && v.getUint16(7) ? { w: v.getUint16(7), h: v.getUint16(5), exif } : null;
    if ((marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xcc && marker !== 0xc8) || marker === 0xda || marker === 0xd9) return null;
    // An EXIF block that states its own orientation.
    if (marker === 0xe1 && v.byteLength >= 10 && ascii(v, 4, 4) === 'Exif') exif ||= await statesOrientation(file, at + 10, v.getUint16(2) - 8);
    at += 2 + v.getUint16(2);
  }
  return null;
}

/** The entries of the directories of a TIFF structure that starts at `base`: the first and all it points to. */
async function directories(file: Blob, base: number, seen: (tags: Map<number, number[]>, first: boolean) => void) {
  const head = await part(file, base, 8);
  if (!head || head.byteLength < 8) return;
  const order = head.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return;
  const le = order === 0x4949, queue = [head.getUint32(4, le)], done = new Set<number>();
  while (queue.length && done.size < 100) {
    const offset = queue.shift()!;
    if (!offset || done.has(offset)) continue;
    const first = !done.size;
    done.add(offset);
    const counted = await part(file, base + offset, 2);
    if (!counted || counted.byteLength < 2) continue;
    const count = Math.min(counted.getUint16(0, le), 1000), v = await part(file, base + offset + 2, count * 12 + 4);
    if (!v) continue;
    const tags = new Map<number, number[]>();
    for (let e = 0; e + 12 <= v.byteLength && e < count * 12; e += 12) {
      const tag = v.getUint16(e, le), type = v.getUint16(e + 2, le), n = v.getUint32(e + 4, le), size = type === 3 ? 2 : type === 4 || type === 13 ? 4 : 0;
      // Only short and long numbers matter here, and never many of them.
      if (!size || !n || n > 64) continue;
      let values: DataView | null = new DataView(v.buffer, v.byteOffset + e + 8, 4);
      if (n * size > 4) values = await part(file, base + v.getUint32(e + 8, le), n * size);
      if (!values || values.byteLength < n * size) continue;
      tags.set(tag, Array.from({ length: n }, (_, i) => (size === 2 ? values!.getUint16(i * 2, le) : values!.getUint32(i * 4, le))));
    }
    seen(tags, first);
    queue.push(...(tags.get(330) ?? []).slice(0, 16), ...(tags.get(34665) ?? []));
    if (v.byteLength >= count * 12 + 4) queue.push(v.getUint32(count * 12, le));
  }
}

async function statesOrientation(file: Blob, base: number, length: number) {
  let found = false;
  await directories(file.slice(base, base + Math.max(0, length)), 0, (tags, first) => { if (first && tags.has(274)) found = true; });
  return found;
}

async function inTiff(file: Blob): Promise<{ found: Found[]; orientation: number }> {
  const found: Found[] = [];
  let orientation = 1;
  await directories(file, 0, (tags, first) => {
    if (first) orientation = tags.get(274)?.[0] ?? 1;
    const at = tags.get(513)?.[0], length = tags.get(514)?.[0];
    if (at && length) found.push({ from: at, length });
    // A picture kept as one strip, packed as JPEG.
    const strip = tags.get(273), size = tags.get(279), packed = tags.get(259)?.[0];
    if (strip?.length === 1 && size?.length === 1 && (packed === 6 || packed === 7)) found.push({ from: strip[0], length: size[0] });
  });
  return { found, orientation };
}

/** The boxes of a CR3 between two places, and those inside the ones that hold others. */
async function boxes(file: Blob, from: number, end: number, depth: number, out: { found: Found[]; orientation: number; sizes: number[]; offsets: number[] }) {
  for (let at = from, n = 0; at + 8 <= end && n < 200; n++) {
    const v = await part(file, at, 16);
    if (!v || v.byteLength < 8) return;
    let size = v.getUint32(0), head = 8;
    const type = ascii(v, 4, 4);
    if (size === 1 && v.byteLength === 16) { size = v.getUint32(8) * 2 ** 32 + v.getUint32(12); head = 16; } else if (size === 0) size = end - at;
    if (size < head) return;
    const body = at + head, stop = Math.min(end, at + size);
    if (depth < 8 && ['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(type)) {
      const track = type === 'trak';
      if (track) out.sizes = out.offsets = [];
      await boxes(file, body, stop, depth + 1, out);
      if (track && out.sizes[0] && out.offsets[0]) out.found.push({ from: out.offsets[0], length: out.sizes[0] });
    } else if (depth < 8 && type === 'uuid') {
      // Canon's preview box has eight more bytes before the box inside it.
      const next = await part(file, body + 16, 16), skip = next && next.byteLength === 16 && ascii(next, 12, 4) === 'PRVW' ? 8 : 0;
      await boxes(file, body + 16 + skip, stop, depth + 1, out);
    } else if (type === 'CMT1') {
      await directories(file.slice(body, stop), 0, (tags, first) => { if (first) out.orientation = tags.get(274)?.[0] ?? 1; });
    } else if (type === 'PRVW' || type === 'THMB') {
      const start = await part(file, body, 48);
      for (let i = 0; start && i + 2 <= start.byteLength; i++) if (start.getUint16(i) === 0xffd8) { out.found.push({ from: body + i, length: stop - body - i }); break; }
    } else if (type === 'stsz') {
      const s = await part(file, body, 16);
      if (s && s.byteLength >= 12) out.sizes = [s.getUint32(4) || (s.byteLength >= 16 ? s.getUint32(12) : 0)];
    } else if (type === 'co64' || type === 'stco') {
      const s = await part(file, body, 16), wide = type === 'co64';
      if (s && s.byteLength >= (wide ? 16 : 12)) out.offsets = [wide ? s.getUint32(8) * 2 ** 32 + s.getUint32(12) : s.getUint32(8)];
    }
    at += size;
  }
}

export async function findPreview(file: Blob): Promise<Preview | null> {
  const head = await part(file, 0, 12);
  if (!head || head.byteLength < 8) return null;
  let found: Found[], orientation: number;
  if (head.byteLength === 12 && ascii(head, 4, 4) === 'ftyp') {
    const out = { found: [] as Found[], orientation: 1, sizes: [] as number[], offsets: [] as number[] };
    await boxes(file, 0, file.size, 0, out);
    ({ found, orientation } = out);
  } else ({ found, orientation } = await inTiff(file));
  let best: (Found & { w: number; h: number; exif: boolean }) | null = null;
  for (const f of found) {
    const size = await jpegSize(file, f.from, f.length);
    if (size && (!best || size.w * size.h > best.w * best.h)) best = { ...f, ...size };
  }
  if (!best) return null;
  return { jpeg: file.slice(best.from, best.from + best.length, 'image/jpeg'), w: best.w, h: best.h, orientation: best.exif || orientation < 1 || orientation > 8 ? 1 : orientation };
}

/** The JPEG with an EXIF block saying how to turn it, unless it already says so. The pixels are not touched. */
export async function withOrientation(jpeg: Blob, orientation: number): Promise<Blob> {
  if (orientation <= 1 || orientation > 8) return jpeg;
  const size = await jpegSize(jpeg, 0, jpeg.size);
  if (!size || size.exif) return jpeg;
  const block = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
  return new Blob([jpeg.slice(0, 2), block, jpeg.slice(2)], { type: 'image/jpeg' });
}
