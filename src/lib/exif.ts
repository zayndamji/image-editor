// Reading photo details (EXIF) in plain words, and writing back only what the person chose.
// The block is written new from those values, so nothing else can ride along: no maker notes, no small copy of the picture.
import { concat, pngChunk, pngChunks } from './png';
import { tiffWith } from './tiff-write';

export interface Entry { type: number; count: number; values: number[]; text: string }
type Ifd = Map<number, Entry>;
export interface Exif { main: Ifd; exif: Ifd; gps: Ifd }

export interface Details {
  exif: Exif;
  camera?: string; lens?: string; settings?: string;
  /** "2024-05-31 14:03:09", as the camera wrote it. */
  date?: string;
  author?: string; copyright?: string; software?: string; description?: string;
  /** Degrees: north and east are positive. */
  location?: { lat: number; lon: number; alt?: number };
  dpi?: number;
  /** Other things the file holds that are only ever removed, in plain words. */
  other: string[];
  orientation: number;
}

/** What to keep or write. Everything off and empty, as at the start, removes it all. */
export interface Choice {
  camera: boolean; date: boolean; author: boolean; location: boolean;
  /** Written in place of what the file says. "2024-05-31 14:03:09". */
  newDate?: string; newAuthor?: string; newCopyright?: string;
  dpi?: number;
}
export const noChoice: Choice = { camera: false, date: false, author: false, location: false };
export const writes = (c: Choice) => c.camera || c.date || c.author || c.location || !!(c.newDate || c.newAuthor || c.newCopyright || c.dpi);

const size: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const utf8 = new TextDecoder();

/** Reads a TIFF structure, which is what an EXIF block is. Offsets that lead outside it are passed over. */
export function parseTiff(b: Uint8Array): Exif {
  const out: Exif = { main: new Map(), exif: new Map(), gps: new Map() };
  if (b.length < 8) return out;
  const v = new DataView(b.buffer, b.byteOffset, b.length), little = b[0] === 0x49;
  if (v.getUint16(2, little) !== 42) return out;
  const read = (at: number, into: Ifd) => {
    if (at < 8 || at + 2 > b.length) return;
    const n = v.getUint16(at, little);
    for (let i = 0; i < n && at + 2 + (i + 1) * 12 <= b.length; i++) {
      const e = at + 2 + i * 12, tag = v.getUint16(e, little), type = v.getUint16(e + 2, little), count = v.getUint32(e + 4, little), length = (size[type] ?? 0) * count;
      if (!length || length > 65536) continue;
      const from = length <= 4 ? e + 8 : v.getUint32(e + 8, little);
      if (from + length > b.length) continue;
      const values: number[] = [];
      let text = '';
      if (type === 2) text = utf8.decode(b.subarray(from, from + length)).replace(/\0[\s\S]*$/, '').trim();
      else for (let k = 0; k < count; k++) {
        const p = from + k * size[type];
        if (type === 3) values.push(v.getUint16(p, little));
        else if (type === 4) values.push(v.getUint32(p, little));
        else if (type === 9) values.push(v.getInt32(p, little));
        else if (type === 5) values.push(v.getUint32(p, little), v.getUint32(p + 4, little));
        else if (type === 10) values.push(v.getInt32(p, little), v.getInt32(p + 4, little));
        else values.push(b[p]);
      }
      into.set(tag, { type, count, values, text });
    }
  };
  read(v.getUint32(4, little), out.main);
  read(out.main.get(0x8769)?.values[0] ?? 0, out.exif);
  read(out.main.get(0x8825)?.values[0] ?? 0, out.gps);
  return out;
}

const ratio = (e: Entry | undefined, i = 0) => (e && e.values[i * 2 + 1] ? e.values[i * 2] / e.values[i * 2 + 1] : undefined);
const degrees = (e: Entry | undefined) => {
  const d = ratio(e, 0), m = ratio(e, 1) ?? 0, s = ratio(e, 2) ?? 0;
  return d === undefined ? undefined : d + m / 60 + s / 3600;
};

/** The EXIF block and other details of a picture file. A file that is cut off or damaged gives what could be read. */
export function readDetails(b: Uint8Array): Details {
  let block: Uint8Array | null = null, dpi: number | undefined;
  const other = new Set<string>(), words: Record<string, string> = {};
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  const exifAt = (from: number, to: number) => { block = b.subarray(ascii(b, from, from + 4) === 'Exif' ? from + 6 : from, to); };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let at = 2; at + 4 <= b.length && b[at] === 0xff && b[at + 1] !== 0xda; ) {
      const marker = b[at + 1], end = Math.min(b.length, at + 2 + v.getUint16(at + 2)), body = at + 4;
      if (marker === 0xe0 && ascii(b, body, body + 4) === 'JFIF' && end >= body + 12) {
        const unit = b[body + 7], x = v.getUint16(body + 8);
        if (unit === 1) dpi = x; else if (unit === 2) dpi = Math.round(x * 2.54);
      } else if (marker === 0xe1 && ascii(b, body, body + 4) === 'Exif') exifAt(body, end);
      else if (marker === 0xe1) other.add('editing data (XMP)');
      else if (marker === 0xed) other.add('news and caption data (IPTC)');
      else if (marker === 0xfe) other.add('a comment');
      if (end <= at + 2) break;
      at = end;
    }
  } else if (ascii(b, 1, 4) === 'PNG') {
    for (let at = 8; at + 12 <= b.length; ) {
      const length = v.getUint32(at), type = ascii(b, at + 4, at + 8), end = Math.min(b.length, at + 8 + length), body = b.subarray(at + 8, end);
      if (type === 'eXIf') exifAt(at + 8, end);
      else if (type === 'pHYs' && body.length === 9 && body[8] === 1) dpi = Math.round(v.getUint32(at + 8) * 0.0254);
      else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        const zero = body.indexOf(0), key = utf8.decode(body.subarray(0, Math.max(0, zero)));
        if (type === 'tEXt' && ['Author', 'Copyright', 'Software', 'Description'].includes(key)) words[key.toLowerCase()] = utf8.decode(body.subarray(zero + 1));
        else other.add(key === 'XML:com.adobe.xmp' ? 'editing data (XMP)' : 'a text note');
      }
      at += 12 + length;
    }
  } else if (ascii(b, 8, 12) === 'WEBP') {
    for (let at = 12; at + 8 <= b.length; ) {
      const length = v.getUint32(at + 4, true), id = ascii(b, at, at + 4), end = Math.min(b.length, at + 8 + length);
      if (id === 'EXIF') exifAt(at + 8, end);
      else if (id === 'XMP ') other.add('editing data (XMP)');
      at += 8 + length + (length & 1);
    }
  } else if (ascii(b, 0, 4) === 'II*\0' || ascii(b, 0, 4) === 'MM\0*') block = b;
  else {
    // HEIC and AVIF keep the block somewhere inside. It starts with the same few letters.
    for (let at = 0; at + 14 < b.length; at++) {
      if (b[at] !== 0x45 || ascii(b, at, at + 6) !== 'Exif\0\0' || (b[at + 6] !== 0x49 && b[at + 6] !== 0x4d) || b[at + 6] !== b[at + 7]) continue;
      block = b.subarray(at + 6);
      break;
    }
  }
  const exif = parseTiff(block ?? new Uint8Array()), { main, exif: more, gps } = exif, text = (ifd: Ifd, tag: number) => ifd.get(tag)?.text || undefined;
  const make = text(main, 0x10f), model = text(main, 0x110);
  const camera = model && make && !model.toLowerCase().startsWith(make.split(' ')[0].toLowerCase()) ? `${make} ${model}` : model ?? make;
  const time = ratio(more.get(0x829a)), f = ratio(more.get(0x829d)), iso = more.get(0x8827)?.values[0], focal = ratio(more.get(0x920a));
  const settings = [time ? (time < 1 ? `1/${Math.round(1 / time)} s` : `${+time.toFixed(1)} s`) : '', f ? `f/${+f.toFixed(1)}` : '', iso ? `ISO ${iso}` : '', focal ? `${+focal.toFixed(1)} mm` : ''].filter(Boolean).join(', ') || undefined;
  const date = (text(more, 0x9003) ?? text(main, 0x132))?.replace(/^(\d{4}):(\d\d):(\d\d)/, '$1-$2-$3');
  const lat = degrees(gps.get(2)), lon = degrees(gps.get(4)), alt = ratio(gps.get(6));
  if (!dpi) {
    const x = ratio(main.get(0x11a)), unit = main.get(0x128)?.values[0] ?? 2;
    if (x && block !== b) dpi = Math.round(unit === 3 ? x * 2.54 : x);
  }
  return {
    exif, camera, lens: text(more, 0xa434), settings, date: date && !date.startsWith('0000') ? date : undefined,
    author: text(main, 0x13b) ?? words.author, copyright: text(main, 0x8298) ?? words.copyright, software: text(main, 0x131) ?? words.software,
    description: text(main, 0x10e) ?? words.description,
    location: lat === undefined || lon === undefined ? undefined : { lat: text(gps, 1) === 'S' ? -lat : lat, lon: text(gps, 3) === 'W' ? -lon : lon, ...(alt !== undefined && { alt: gps.get(5)?.values[0] === 1 ? -alt : alt }) },
    dpi, other: [...other], orientation: main.get(0x112)?.values[0] ?? 1,
  };
}

const textEntry = (text: string): Entry => ({ type: 2, count: new TextEncoder().encode(text).length + 1, values: [], text });
const short = (n: number): Entry => ({ type: 3, count: 1, values: [n], text: '' });
const exifDate = (date: string) => textEntry(date.replace(/^(\d{4})-(\d\d)-(\d\d)/, '$1:$2:$3'));

/** The entries that the choice keeps or writes. `orientation` is only needed while the pixels are as the camera stored them. */
export function chosen(from: Details, c: Choice, orientation = 1): Exif {
  const out: Exif = { main: new Map(), exif: new Map(), gps: new Map() };
  const keep = (part: keyof Exif, ...tags: number[]) => { for (const t of tags) { const e = from.exif[part].get(t); if (e) out[part].set(t, e); } };
  if (c.camera) {
    keep('main', 0x10f, 0x110);
    keep('exif', 0x829a, 0x829d, 0x8822, 0x8827, 0x9201, 0x9202, 0x9204, 0x9207, 0x9209, 0x920a, 0xa402, 0xa403, 0xa405, 0xa432, 0xa433, 0xa434);
  }
  if (c.date && !c.newDate) { keep('main', 0x132); keep('exif', 0x9003, 0x9004, 0x9010, 0x9011, 0x9012, 0x9290, 0x9291, 0x9292); }
  if (c.newDate) { out.main.set(0x132, exifDate(c.newDate)); out.exif.set(0x9003, exifDate(c.newDate)); out.exif.set(0x9004, exifDate(c.newDate)); }
  const author = c.newAuthor || (c.author ? from.author : ''), copyright = c.newCopyright || (c.author ? from.copyright : '');
  if (author) out.main.set(0x13b, textEntry(author));
  if (copyright) out.main.set(0x8298, textEntry(copyright));
  if (c.location && from.location) out.gps = new Map(from.exif.gps);
  if (c.dpi) {
    const d: Entry = { type: 5, count: 1, values: [Math.round(c.dpi), 1], text: '' };
    out.main.set(0x11a, d); out.main.set(0x11b, d); out.main.set(0x128, short(2));
  }
  if (orientation > 1 && orientation <= 8) out.main.set(0x112, short(orientation));
  return out;
}

/** An EXIF block holding these entries, or null when there are none. */
export function writeExif({ main, exif, gps }: Exif): Uint8Array<ArrayBuffer> | null {
  if (!main.size && !exif.size && !gps.size) return null;
  const first = new Map(main);
  const pointer = (): Entry => ({ type: 4, count: 1, values: [0], text: '' });
  if (exif.size) first.set(0x8769, pointer());
  if (gps.size) first.set(0x8825, pointer());
  const bytes = (e: Entry) => {
    if (e.type === 2) return concat([new TextEncoder().encode(e.text), new Uint8Array(1)]);
    const unit = e.type === 5 || e.type === 10 ? 4 : size[e.type], out = new Uint8Array(e.values.length * unit), v = new DataView(out.buffer);
    e.values.forEach((n, i) => { if (unit === 4) v.setUint32(i * 4, n >>> 0); else if (unit === 2) v.setUint16(i * 2, n); else out[i] = n; });
    return out;
  };
  const length = (ifd: Ifd) => (ifd.size ? 2 + ifd.size * 12 + 4 + [...ifd.values()].reduce((n, e) => { const l = bytes(e).length; return n + (l > 4 ? l + (l & 1) : 0); }, 0) : 0);
  const at = { main: 8, exif: 8 + length(first), gps: 8 + length(first) + length(exif) };
  if (exif.size) first.set(0x8769, { ...pointer(), values: [at.exif] });
  if (gps.size) first.set(0x8825, { ...pointer(), values: [at.gps] });
  const out = new Uint8Array(at.gps + length(gps)), v = new DataView(out.buffer);
  out.set([0x4d, 0x4d, 0, 42, 0, 0, 0, 8]);
  for (const [start, ifd] of [[at.main, first], [at.exif, exif], [at.gps, gps]] as const) {
    if (!ifd.size) continue;
    v.setUint16(start, ifd.size);
    let data = start + 2 + ifd.size * 12 + 4;
    [...ifd].sort((a, b) => a[0] - b[0]).forEach(([tag, e], i) => {
      const p = start + 2 + i * 12, body = bytes(e);
      v.setUint16(p, tag); v.setUint16(p + 2, e.type); v.setUint32(p + 4, e.type === 2 ? body.length : e.count);
      if (body.length <= 4) out.set(body, p + 8);
      else { v.setUint32(p + 8, data); out.set(body, data); data += body.length + (body.length & 1); }
    });
  }
  return out;
}

function jpegWith(b: Uint8Array, block: Uint8Array | null, dpi?: number) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), kept: Uint8Array[] = [];
  let at = 2, jfif: Uint8Array | null = null;
  while (at + 4 <= b.length && b[at] === 0xff && b[at + 1] !== 0xda) {
    const marker = b[at + 1], end = at + 2 + v.getUint16(at + 2);
    if (end > b.length || end <= at + 2) throw new Error('The JPEG is damaged.');
    if (marker === 0xe0 && ascii(b, at + 4, at + 8) === 'JFIF') jfif = b.slice(at, end);
    else if (!(marker === 0xe1 && ascii(b, at + 4, at + 8) === 'Exif')) kept.push(b.subarray(at, end));
    at = end;
  }
  if (dpi) {
    jfif ??= new Uint8Array([0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
    const d = Math.min(65535, Math.round(dpi));
    jfif.set([1, d >> 8, d & 255, d >> 8, d & 255], 11);
  }
  let app1 = new Uint8Array();
  if (block) {
    if (block.length + 8 > 65535) throw new Error('These details are too long to fit in a JPEG.');
    app1 = concat([new Uint8Array([0xff, 0xe1, (block.length + 8) >> 8, (block.length + 8) & 255, 69, 120, 105, 102, 0, 0]), block]);
  }
  return concat([b.subarray(0, 2), ...(jfif ? [jfif] : []), app1, ...kept, b.subarray(at)]);
}

function pngWith(b: Uint8Array, block: Uint8Array | null, dpi?: number) {
  const extra: Uint8Array[] = [];
  if (dpi) {
    const body = new Uint8Array(9), v = new DataView(body.buffer), perMeter = Math.round(dpi / 0.0254);
    v.setUint32(0, perMeter); v.setUint32(4, perMeter); body[8] = 1;
    extra.push(pngChunk('pHYs', body));
  }
  if (block) extra.push(pngChunk('eXIf', block));
  const chunks = pngChunks(b).filter((c) => c.type !== 'eXIf' && !(dpi && c.type === 'pHYs'));
  return concat([b.subarray(0, 8), ...chunks.flatMap((c) => (c.type === 'IHDR' ? [b.subarray(c.start, c.end), ...extra] : [b.subarray(c.start, c.end)]))]);
}

/** A plain WebP gets the longer header that says what else it holds. */
function webpWith(b: Uint8Array, block: Uint8Array | null) {
  if (!block) return b.slice();
  const v = new DataView(b.buffer, b.byteOffset, b.length), id = ascii(b, 12, 16);
  let head: Uint8Array, rest = b.subarray(12);
  if (id === 'VP8X') { head = b.slice(12, 30); rest = b.subarray(30); } else {
    let w: number, h: number, alpha = 0;
    if (id === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; }
    else if (id === 'VP8L') { const bits = v.getUint32(21, true); w = (bits & 0x3fff) + 1; h = ((bits >>> 14) & 0x3fff) + 1; alpha = bits & 0x10000000 ? 0x10 : 0; }
    else throw new Error('This WebP can’t hold details.');
    head = new Uint8Array([86, 80, 56, 88, 10, 0, 0, 0, alpha, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, 0, (h - 1) & 255, ((h - 1) >> 8) & 255, 0]);
  }
  head[8] |= 0x08;
  const chunk = new Uint8Array(8 + block.length + (block.length & 1));
  chunk.set([69, 88, 73, 70]);
  new DataView(chunk.buffer).setUint32(4, block.length, true);
  chunk.set(block, 8);
  const out = concat([b.subarray(0, 12), head, rest, chunk]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}

/** The formats details can be written into here. TIFF takes them while it is made. */
export const takesDetails = (format: string) => format === 'jpeg' || format === 'png' || format === 'webp' || format === 'tiff';

/** A file that has had its details removed, with the chosen ones put in. */
export function addDetails(file: Uint8Array, format: string, from: Details, choice: Choice, orientation = 1): Uint8Array<ArrayBuffer> {
  const block = writeExif(chosen(from, choice, orientation));
  if (format === 'jpeg') return jpegWith(file, block, choice.dpi);
  if (format === 'png') return pngWith(file, block, choice.dpi);
  if (format === 'webp') return webpWith(file, block);
  if (format === 'tiff') return tiffWith(file, chosen(from, choice, orientation));
  return file as Uint8Array<ArrayBuffer>;
}
