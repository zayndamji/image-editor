/** Writes ZIP files, and reads locked ones. Runs in a worker, and in Node for the tests. */
import { BlobReader, BlobWriter, configure, ERR_INVALID_PASSWORD, ZipReader, ZipWriter, type Entry, type FileEntry } from '@zip.js/zip.js/lib/zip-core-native.js';

configure({ useWebWorkers: false }); // this is a worker already
export interface Source { file: Blob; password: string }
export interface Part {
  path: string; folder: boolean; date: number | null;
  /** One of the files of a source, a new file, or nothing for a new folder. */
  from: { zip: number; index: number } | { file: Blob } | null;
}
/** `keep` copies what is packed already and packs only new files. The others pack everything anew. */
export interface Packing { level: 'keep' | 'small' | 'none'; password: string }

const levels = { keep: 6, small: 9, none: 0 };
const plainly = (e: unknown, path: string) => new Error((e as Error)?.message === ERR_INVALID_PASSWORD ? 'The password does not open this ZIP.' : /too large|memory/i.test(String((e as Error)?.message)) ? (e as Error).message : `${path || 'This ZIP'} is damaged, so it can’t be read.`);
const entriesOf = async (file: Blob) => { const reader = new ZipReader(new BlobReader(file)); try { return await reader.getEntries(); } finally { await reader.close(); } };

/** One file, unpacked. It stops at the size the ZIP names, since a zip bomb claims to be small. */
async function unpack(entry: Entry, password: string, limit = Infinity): Promise<Blob> {
  if (entry.uncompressedSize > limit) throw new Error('This file is too large to unpack here.');
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  await (entry as FileEntry).getData(new WritableStream<Uint8Array<ArrayBuffer>>({
    write(chunk) { length += chunk.length; if (length > entry.uncompressedSize) throw new Error('damaged'); parts.push(chunk.slice()); },
  }), { password: password || undefined, checkCrc32: true, checkAuthenticationCode: true });
  if (length !== entry.uncompressedSize) throw new Error('damaged');
  return new Blob(parts);
}

export async function writeZip(sources: Source[], parts: Part[], { level, password }: Packing, tell?: (part: number) => void): Promise<Blob> {
  const lists = await Promise.all(sources.map(async (s) => { try { return await entriesOf(s.file); } catch (e) { throw plainly(e, ''); } }));
  const writer = new ZipWriter(new BlobWriter('application/zip')), lock = password ? { password, encryptionStrength: 3 as const } : {};
  const sizeOf = (p: Part) => (p.from ? ('file' in p.from ? p.from.file.size : lists[p.from.zip][p.from.index].compressedSize) : 0) + 1;
  const total = parts.reduce((n, p) => n + sizeOf(p), 0);
  let done = 0;
  for (const p of parts) {
    const options = { ...(p.date !== null && { lastModDate: new Date(p.date) }), ...lock, level: levels[level] };
    try {
      if (!p.from) await writer.add(`${p.path}/`, undefined, { directory: true, ...(p.date !== null && { lastModDate: new Date(p.date) }) });
      else if ('file' in p.from) await writer.add(p.path, new BlobReader(p.from.file), { ...options, onprogress: async (now) => { tell?.((done + now) / total); } });
      else {
        const entry = lists[p.from.zip][p.from.index], source = sources[p.from.zip];
        if (entry.directory) await writer.add(`${p.path}/`, undefined, { entry, directory: true });
        else if (level === 'keep' && (password || !entry.encrypted)) {
          const packed = await (entry as FileEntry).getData(new BlobWriter(), { password: source.password || undefined, passThrough: 'compressed', checkAuthenticationCode: true });
          await writer.add(p.path, new BlobReader(packed), { entry, passThrough: 'compressed', ...lock });
        // AES leaves out the checksum, so an unlocked file is packed anew to get one.
        } else await writer.add(p.path, new BlobReader(await unpack(entry, source.password)), { entry, ...options, ...(level === 'keep' && entry.compressionMethod === 0 && { level: 0 }) });
      }
    } catch (e) { throw plainly(e, p.path); }
    done += sizeOf(p);
    tell?.(done / total);
  }
  return writer.close();
}

let last: { file: Blob; list: Promise<Entry[]> } | null = null;
/** One locked file. The list of the ZIP is kept for the next one. */
export async function readLocked({ file, password }: Source, index: number, limit: number): Promise<Blob> {
  if (last?.file !== file) last = { file, list: entriesOf(file) };
  let path = '';
  try { const entry = (await last.list)[index]; path = entry.filename; return await unpack(entry, password, limit); } catch (e) { throw plainly(e, path); }
}
/** Whether a password fits, tried on one file. The old kind of lock lets some wrong ones pass at first, so small files are read whole. */
export async function checkPassword({ file, password }: Source, index: number): Promise<boolean> {
  const entry = (await entriesOf(file))[index] as FileEntry;
  try {
    if (entry.uncompressedSize < 2e7) await unpack(entry, password);
    else await entry.getData(new BlobWriter(), { password, checkPasswordOnly: true });
    return true;
  } catch { return false; }
}
