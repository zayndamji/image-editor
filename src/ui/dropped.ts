import type { Added } from './zips.svelte';

/** The files of a chosen folder, or plain files, with their paths. */
export const withPaths = (files: Iterable<File>): Added[] => [...files].map((file) => ({ file, path: file.webkitRelativePath || file.name }));

/** Everything dropped, folders with all in them. Call it while the drop is handled: afterwards the browser forgets it. */
export async function droppedFiles(data: DataTransfer): Promise<Added[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter((e) => !!e), plain = withPaths(data.files), out: Added[] = [];
  if (!entries.some((e) => e.isDirectory)) return plain;
  async function walk(entry: FileSystemEntry, folder: string): Promise<void> {
    if (entry.isFile) { out.push({ path: folder + entry.name, file: await new Promise<File>((done, fail) => (entry as FileSystemFileEntry).file(done, fail)) }); return; }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) { // it hands over at most 100 at a time
      const some = await new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));
      if (!some.length) return;
      for (const e of some) await walk(e, `${folder}${entry.name}/`);
    }
  }
  for (const e of entries) await walk(e, '');
  return out;
}
