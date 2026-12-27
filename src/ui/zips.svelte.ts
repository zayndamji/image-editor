import { fileSize } from '../lib/files';
import { listZip, readEntry, saveName, type ZipEntry } from '../lib/zip';

/** The open ZIP archive. Only its list is in memory: a file is unpacked when it is opened or saved. */
class Zips {
  file = $state.raw<File | null>(null);
  entries = $state.raw<ZipEntry[]>([]);
  /** Whether the list is on screen. */
  shown = $state(false);

  /** Returns what went wrong, or an empty string. */
  async open(file: File): Promise<string> {
    try {
      this.entries = (await listZip(file)).filter((e) => !e.folder);
      this.file = file;
      this.shown = true;
      return '';
    } catch (e) { return `${file.name}: ${(e as Error).message}`; }
  }
  close() { this.file = null; this.entries = []; this.shown = false; }
  async take(entry: ZipEntry): Promise<File> { return new File([await readEntry(this.file!, entry)], saveName(entry.path)); }
  get summary() { return `${this.entries.length} ${this.entries.length === 1 ? 'file' : 'files'}, ${fileSize(this.entries.reduce((n, e) => n + e.size, 0))} unpacked`; }
}
export const zips = new Zips();
