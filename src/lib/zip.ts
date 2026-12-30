/**
 * Reads ZIP archives without unpacking them: the list comes from the directory at the end, and each file is
 * unpacked only when asked for, never to more than it says.
 */
export interface ZipEntry {
  /** The path with anything odd taken out. */
  path: string;
  /** The path was not an ordinary one. */
  odd: boolean;
  folder: boolean; size: number; compressed: number; method: number; encrypted: boolean; crc: number;
  /** Where its local header starts. */
  offset: number;
  /** Its place in the ZIP's own list. */
  index: number;
  date: Date | null;
}

const bad = () => new Error('This ZIP file is damaged or cut off.');
const MOST_ENTRIES = 100_000, LARGEST_DIRECTORY = 64e6;
export const LARGEST_FILE = 1e9;

export const isZip = (head: Uint8Array) => head[0] === 0x50 && head[1] === 0x4b && ((head[2] === 3 && head[3] === 4) || (head[2] === 5 && head[3] === 6));

async function view(file: Blob, from: number, length: number): Promise<DataView> {
  if (!(from >= 0 && length >= 0 && from + length <= file.size)) throw bad();
  return new DataView(await file.slice(from, from + length).arrayBuffer());
}
const u64 = (v: DataView, at: number) => {
  const n = v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;
  if (!Number.isSafeInteger(n)) throw bad();
  return n;
};

/** The old character set of ZIP names that are not marked as UTF-8. */
const cp437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
function nameOf(bytes: Uint8Array, utf8: boolean): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch {
    return utf8 ? new TextDecoder().decode(bytes) : Array.from(bytes, (b) => (b < 128 ? String.fromCharCode(b) : cp437[b - 128])).join('');
  }
}

/** Takes out what could reach outside a folder or disguise a name: "..", drive letters, control and direction marks. */
export function cleanPath(path: string): string {
  return path.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').split(/[/\\]/)
    .filter((part, i) => part && part !== '.' && part !== '..' && !(i === 0 && /^[a-z]:$/i.test(part))).join('/');
}
/** A name to save one file as. */
export const saveName = (path: string) => cleanPath(path).split('/').pop()!.replace(/[<>:"|?*]/g, '_').slice(-200) || 'file';

/** Dates are in the time of whoever made the ZIP, in steps of two seconds. */
function dateOf(date: number, time: number): Date | null {
  const month = (date >> 5) & 15, day = date & 31;
  return month && month < 13 && day ? new Date(1980 + (date >> 9), month - 1, day, time >> 11, (time >> 5) & 63, (time & 31) * 2) : null;
}

export async function listZip(file: Blob): Promise<ZipEntry[]> {
  // The end record is the last thing, before a comment of at most 65535 bytes.
  const tail = Math.min(file.size, 22 + 65535 + 20), end = await view(file, file.size - tail, tail);
  let at = tail - 22;
  while (at >= 0 && !(end.getUint32(at, true) === 0x06054b50 && at + 22 + end.getUint16(at + 20, true) === tail)) at--;
  if (at < 0) throw new Error('This is not a ZIP file, or it is damaged or cut off.');
  let count = end.getUint16(at + 10, true), size = end.getUint32(at + 12, true), start = end.getUint32(at + 16, true);
  let directoryEnd = file.size - tail + at, shift: number;
  if (at >= 20 && end.getUint32(at - 20, true) === 0x07064b50) { // ZIP64
    let record = directoryEnd - 20 - 56, v = await view(file, record, 56);
    if (v.getUint32(0, true) !== 0x06064b50) { record = u64(end, at - 12); v = await view(file, record, 56); }
    if (v.getUint32(0, true) !== 0x06064b50) throw bad();
    count = u64(v, 32); size = u64(v, 40); start = u64(v, 48);
    directoryEnd = record;
  }
  // Something may sit in front of the archive, as in self-extracting ones. All offsets are then short by its length.
  shift = directoryEnd - size - start;
  if (shift < 0 || size > LARGEST_DIRECTORY) throw bad();
  if (count > MOST_ENTRIES) throw new Error(`This ZIP holds more than ${MOST_ENTRIES.toLocaleString('en')} files, which is more than can be listed here.`);
  const v = await view(file, start + shift, size), bytes = new Uint8Array(v.buffer), list: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > size || v.getUint32(p, true) !== 0x02014b50) throw bad();
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true);
    let compressed = v.getUint32(p + 20, true), unpacked = v.getUint32(p + 24, true), offset = v.getUint32(p + 42, true);
    const nameLength = v.getUint16(p + 28, true), extraLength = v.getUint16(p + 30, true), next = p + 46 + nameLength + extraLength + v.getUint16(p + 32, true);
    if (next > size) throw bad();
    const name = nameOf(bytes.subarray(p + 46, p + 46 + nameLength), !!(flags & 0x800));
    for (let x = p + 46 + nameLength, stop = x + extraLength; x + 4 <= stop;) {
      const id = v.getUint16(x, true), length = v.getUint16(x + 2, true);
      if (x + 4 + length > stop) break;
      if (id === 1) { // 64-bit values, only for the fields that are full
        let q = x + 4;
        const next64 = () => { if (q + 8 > x + 4 + length) throw bad(); q += 8; return u64(v, q - 8); };
        if (unpacked === 0xffffffff) unpacked = next64();
        if (compressed === 0xffffffff) compressed = next64();
        if (offset === 0xffffffff) offset = next64();
      }
      x += 4 + length;
    }
    const folder = /[/\\]$/.test(name), path = cleanPath(name);
    if (path) list.push({ path, odd: path !== name.replace(/\/$/, ''), folder, size: unpacked, compressed, method, encrypted: !!(flags & 1), crc, offset: offset + shift, index: i, date: dateOf(v.getUint16(p + 14, true), v.getUint16(p + 12, true)) });
    p = next;
  }
  return list;
}

const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });

const more = (crc: number, bytes: Uint8Array) => { for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8); return crc; };
/** The checksum ZIP files use, of a file that is not in one yet. */
export async function crcOf(file: Blob, signal?: AbortSignal): Promise<number> {
  const reader = file.stream().getReader();
  let crc = 0xffffffff;
  try {
    for (let r = await reader.read(); !r.done; r = await reader.read()) { signal?.throwIfAborted(); crc = more(crc, r.value); }
  } finally { void reader.cancel().catch(() => {}); }
  return (crc ^ 0xffffffff) >>> 0;
}

/** One file out of the archive. */
export async function readEntry(file: Blob, entry: ZipEntry, limit = LARGEST_FILE): Promise<Blob> {
  if (entry.encrypted) throw new Error('This file is locked with a password, which is not supported.');
  if (entry.method !== 0 && entry.method !== 8) throw new Error('This file is packed in a way that is not supported.');
  if (entry.size > limit) throw new Error('This file is too large to unpack here.');
  const head = await view(file, entry.offset, 30);
  if (head.getUint32(0, true) !== 0x04034b50) throw bad();
  const from = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  if (from + entry.compressed > file.size) throw bad();
  const packed = file.slice(from, from + entry.compressed).stream();
  const reader = (entry.method === 8 ? packed.pipeThrough(new DecompressionStream('deflate-raw')) : packed).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let length = 0, crc = 0xffffffff;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > entry.size) throw bad(); // a zip bomb claims to be small
      crc = more(crc, value);
      parts.push(value as Uint8Array<ArrayBuffer>);
    }
  } catch { void reader.cancel().catch(() => {}); throw bad(); }
  if (length !== entry.size || (crc ^ 0xffffffff) >>> 0 !== entry.crc) throw bad();
  return new Blob(parts);
}
