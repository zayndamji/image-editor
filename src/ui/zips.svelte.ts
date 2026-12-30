import { zipWorker, type Packing, type Part, type Source } from '../engine/zip';
import { fileSize, isSound, isVideo, detectFormat } from '../lib/files';
import { crcOf, LARGEST_FILE, listZip, readEntry, saveName, type ZipEntry } from '../lib/zip';
import { addTo, expand, folderOf, folders, splitUp, unique, type ZipItem } from '../lib/zip-edit';
import { download } from './store.svelte';

export type ZipTool = 'extract' | 'add' | 'arrange' | 'clean' | 'compress' | 'password' | 'split' | 'join' | 'details';
/** Where the bytes of a file are: in a ZIP, in a file that was added, or nowhere for a new folder. */
type From = { source: Source; entry: ZipEntry } | { file: File } | null;
const from = (i: ZipItem) => i.from as From;
interface State { items: ZipItem[]; level: Packing['level']; password: string }
/** Files with folders in their paths, from a chosen or dropped folder. */
export interface Added { path: string; file: File }

const empty = (): State => ({ items: [], level: 'keep', password: '' });
const itemOf = ({ path, file }: Added): ZipItem => ({ path, folder: false, size: file.size, packed: file.size, date: new Date(file.lastModified), crc: 0, locked: false, odd: false, from: { file } satisfies From });

/** An open ZIP. Only its list is in memory. A file is unpacked when it is looked at, opened or saved. */
export class ZipFile {
  readonly id = crypto.randomUUID();
  name = $state('');
  state = $state.raw<State>(empty());
  /** The size of the file it came from or was last saved as. */
  size = $state<number | null>(null);
  /** The folder on screen, as "a/b/". */
  folder = $state('');
  /** What is chosen in the list, by path. A folder ends in a slash. */
  chosen = $state.raw<ReadonlySet<string>>(new Set());
  query = $state('');
  /** Counts up when a password was found, which nothing else shows. */
  private opened = $state(0);
  private saved = $state.raw<{ state: State; name: string } | null>(null);
  private past = $state.raw<State[]>([]);
  private future = $state.raw<State[]>([]);
  /** Documents such as .docx are ZIPs too, and keep their ending. */
  private readonly ending: string;
  constructor(name: string, state: State, size: number | null) {
    this.name = name;
    this.ending = /\.[a-z0-9]{2,5}$/i.exec(name)?.[0] ?? '.zip';
    this.state = state;
    this.size = size;
    if (size !== null) this.saved = { state, name };
  }
  get items() { return this.state.items; }
  get files() { return this.items.filter((i) => !i.folder); }
  /** What the tools work on: what is chosen, or everything. */
  get picked() { return this.chosen.size ? expand(this.items, this.chosen) : this.items; }
  get changed() { return !this.saved || this.saved.state !== this.state || this.saved.name !== this.name; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  get locked() { void this.opened; return this.items.some(shut); }
  get saveName() { const n = saveName(this.name.trim() || 'files'); return n.toLowerCase().endsWith(this.ending.toLowerCase()) || /\.(zip|cbz)$/i.test(n) ? n : n + this.ending; }
  get stem() { return this.name.replace(/(.)\.[a-z0-9]{2,5}$/i, '$1') || 'files'; }
  change(next: Partial<State>) {
    this.past = [...this.past.slice(-99), this.state];
    this.future = [];
    this.show({ ...this.state, ...next });
  }
  private show(state: State) {
    this.state = state;
    const keys = new Set([...state.items.filter((i) => !i.folder).map((i) => i.path), ...folders(state.items)]);
    this.chosen = new Set([...this.chosen].filter((k) => keys.has(k)));
    while (this.folder && !keys.has(this.folder)) this.folder = folderOf(this.folder);
  }
  undo() { const s = this.past.at(-1); if (!s) return; this.future = [...this.future, this.state]; this.past = this.past.slice(0, -1); this.show(s); }
  redo() { const s = this.future.at(-1); if (!s) return; this.past = [...this.past, this.state]; this.future = this.future.slice(0, -1); this.show(s); }
  /** Notes checksums that were worked out. That changes nothing in the ZIP, so it is no step to undo. */
  note(crcs: Map<ZipItem, number>) {
    const next = { ...this.state, items: this.items.map((i) => (crcs.has(i) ? { ...i, crc: crcs.get(i)! } : i)) };
    if (this.saved?.state === this.state) this.saved = { ...this.saved, state: next };
    this.state = next;
  }
  /** The password fits: use it, and keep it for the saved file too. */
  unlock(password: string) {
    for (const i of this.items) { const f = from(i); if (i.locked && f && 'source' in f && !f.source.password) f.source.password = password; }
    const next = { ...this.state, password }, clean = this.saved?.state === this.state;
    this.state = next;
    if (clean) this.saved = { ...this.saved!, state: next };
    this.opened++;
  }
  done(state: State, name: string, size: number) { this.saved = { state, name }; this.size = size; }
}
/** Locked, and its password is not known yet. */
const shut = (i: ZipItem) => { const f = from(i); return i.locked && !!f && 'source' in f && !f.source.password; };

function put(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
type PickFolder = (o: { mode: 'readwrite'; id: string }) => Promise<FileSystemDirectoryHandle>;
const pickFolder = (window as unknown as { showDirectoryPicker?: PickFolder }).showDirectoryPicker;

/** What a file inside a ZIP looks like, for the window that shows it. */
export interface Look { item: ZipItem; file: File; kind: 'picture' | 'video' | 'audio' | 'other' }

class Zips {
  items = $state.raw<ZipFile[]>([]);
  chosen = $state.raw<ZipFile | null>(null);
  tool = $state<ZipTool>('extract');
  /** Stands in while nothing is open. */
  private blank = $state.raw(new ZipFile('', empty(), null));
  get subject() { return this.chosen ?? this.blank; }
  /** What to do with an added file whose name is taken. */
  clash = $state<'replace' | 'both'>('replace');
  /** Set by the split tool, in MB. */
  most = $state(25);
  /** What is being worked on, in words, or nothing, and how much of it is done. */
  busy = $state('');
  part = $state(0);
  /** Something to say about the last thing done. */
  message = $state('');
  look = $state.raw<Look | null>(null);
  /** Whether files can be put into a folder on this device, which not every browser allows. */
  readonly toFolder = !!pickFolder;
  private stopper: AbortController | null = null;
  stop() { this.stopper?.abort(); }
  /** Work that can be stopped. Only one at a time. What goes wrong is said. */
  private async work(name: string, job: (signal: AbortSignal) => Promise<string | void>) {
    if (this.busy) return;
    const stopper = this.stopper = new AbortController();
    this.busy = name;
    this.part = 0;
    this.message = '';
    try { const said = await job(stopper.signal); if (said && !stopper.signal.aborted) this.message = said; } catch (e) {
      if (!stopper.signal.aborted && (e as Error).name !== 'AbortError') this.message = (e as Error).message;
    } finally { if (this.stopper === stopper) { this.stopper = null; this.busy = ''; } }
  }

  private put(zip: ZipFile, show: boolean) {
    if (!this.items.length) { const { level } = this.blank.state; if (level !== 'keep') zip.change({ level }); this.blank = new ZipFile('', empty(), null); }
    this.items = [...this.items, zip];
    if (!this.chosen || show) this.chosen = zip;
  }
  /** Opens a ZIP. Returns what went wrong, or an empty string. */
  async open(file: File, show: boolean): Promise<string> {
    try {
      const source: Source = { file, password: '' };
      const items = unique((await listZip(file)).map((entry): ZipItem => ({ path: entry.path, folder: entry.folder, size: entry.size, packed: entry.compressed, date: entry.date, crc: entry.crc, locked: entry.encrypted, odd: entry.odd, from: { source, entry } satisfies From })));
      this.put(new ZipFile(file.name, { ...empty(), items }, file.size), show);
      return '';
    } catch (e) { return `${file.name}: ${(e as Error).message}`; }
  }
  /** Adds files to the ZIP on screen, or makes one of them. */
  add(added: Added[]) {
    if (!added.length) return;
    const items = added.map(itemOf), zip = this.chosen;
    this.message = '';
    if (!zip) {
      const top = new Set(added.map((a) => a.path.split('/')[0])), one = top.size === 1 ? [...top][0] : '';
      const name = `${one ? one.replace(/(.)\.[^.]+$/, '$1') : 'files'}.zip`, made = new ZipFile(name, { ...empty(), items: unique(items) }, null);
      return this.put(made, true);
    }
    const { items: next, replaced } = addTo(zip.items, items, zip.folder, this.clash);
    zip.change({ items: next });
    if (replaced) this.message = `${replaced} ${replaced === 1 ? 'file was' : 'files were'} replaced. Undo brings ${replaced === 1 ? 'it' : 'them'} back.`;
  }
  /** Puts all files of another open ZIP into this one. */
  join(zip: ZipFile, other: ZipFile, own: boolean) {
    const { items } = addTo(zip.items, other.items, own ? `${other.stem.replace(/[/\\]/g, '-')}/` : '', 'both');
    zip.change({ items });
  }
  remove(zip: ZipFile) {
    if (zip === this.chosen) this.stop();
    const at = this.items.indexOf(zip);
    if (zip === this.chosen) this.chosen = this.items[at + 1] ?? this.items[at - 1] ?? null;
    this.items = this.items.filter((z) => z !== zip);
    this.look = null;
    this.message = '';
  }
  closeAll() { this.stop(); this.items = []; this.chosen = null; this.look = null; this.message = ''; this.blank = new ZipFile('', empty(), null); }

  /** Whether the password fits. Then the ZIP is open. */
  async unlock(zip: ZipFile, password: string): Promise<boolean> {
    // The smallest file is the quickest to try, but an empty one proves nothing with the old kind of lock.
    const locked = zip.items.filter(shut).sort((a, b) => a.size - b.size), one = locked.find((i) => i.size > 0) ?? locked[0], f = one && from(one);
    if (!f || !('source' in f)) return true;
    const worker = zipWorker();
    let fits = false;
    try { fits = await worker.ask('checkPassword', { ...f.source, password }, f.entry.index); } catch { /* it does not fit */ } finally { worker.close(); }
    if (fits) zip.unlock(password);
    return fits;
  }

  /** Hands over the files one by one, unpacked, so that only one is in memory. */
  private async each(items: ZipItem[], signal: AbortSignal, use: (file: File, item: ZipItem) => Promise<void> | void) {
    const files = items.filter((i) => !i.folder), total = files.reduce((n, i) => n + i.size + 1, 0);
    if (files.some(shut)) throw new Error('Type the password of this ZIP first.');
    let worker: ReturnType<typeof zipWorker> | null = null, done = 0;
    try {
      for (const i of files) {
        signal.throwIfAborted();
        const f = from(i)!, name = saveName(i.path), about = { lastModified: i.date?.getTime() };
        let file: File;
        if ('file' in f) file = new File([f.file], name, { ...about, type: f.file.type });
        else {
          try {
            file = new File([f.entry.encrypted ? await (worker ??= zipWorker(signal)).ask('readLocked', { ...f.source }, f.entry.index, LARGEST_FILE) : await readEntry(f.source.file, f.entry)], name, about);
          } catch (e) { signal.throwIfAborted(); throw new Error(`${i.path}: ${(e as Error).message}`); }
        }
        signal.throwIfAborted();
        await use(file, i);
        done += i.size + 1;
        this.part = done / total;
      }
    } finally { worker?.close(); }
  }
  private async pack(items: ZipItem[], { level, password }: Packing, signal: AbortSignal, tell = (part: number) => { this.part = part; }): Promise<Blob> {
    if (items.some(shut)) throw new Error('Type the password of this ZIP first.');
    const sources: Source[] = [], at = new Map<Source, number>();
    const parts = items.map((i): Part => {
      const f = from(i), about = { path: i.path, folder: i.folder, date: i.date?.getTime() ?? null };
      if (!f) return { ...about, from: null };
      if ('file' in f) return { ...about, from: { file: f.file } };
      if (!at.has(f.source)) { at.set(f.source, sources.length); sources.push({ file: f.source.file, password: f.source.password }); }
      return { ...about, from: { zip: at.get(f.source)!, index: f.entry.index } };
    });
    const worker = zipWorker(signal, tell);
    try { return await worker.ask('writeZip', sources, parts, { level, password }); } finally { worker.close(); }
  }
  /** Saves the ZIP on screen as it is now. */
  save() {
    const zip = this.chosen;
    if (!zip || !zip.changed || !zip.items.length) return;
    const { state } = zip, before = zip.size, name = zip.saveName;
    return this.work('Saving', async (signal) => {
      const blob = await this.pack(state.items, state, signal);
      if (!this.items.includes(zip)) return;
      put(blob, name);
      if (zip.name === name || zip.state === state) zip.name = name;
      zip.done(state, name, blob.size);
      if (state.level === 'small' && before) return blob.size < before * 0.995 ? `Saved at ${fileSize(blob.size)}, ${Math.round((1 - blob.size / before) * 100)}% smaller than before.` : 'Saved. It was already about as small as it gets.';
    });
  }
  /** Saves some of the files as a ZIP of their own. */
  saveAs(items: ZipItem[], stem: string) {
    const { state } = this.subject;
    return this.work('Saving', async (signal) => { put(await this.pack(items, state, signal), `${saveName(stem)}.zip`); });
  }
  saveParts(zip: ZipFile, most: number) {
    const { parts } = splitUp(zip.items, most);
    return this.work('Splitting', async (signal) => {
      for (const [n, items] of parts.entries()) {
        const blob = await this.pack(items, zip.state, signal, (part) => { this.part = (n + part) / parts.length; });
        put(blob, `${saveName(zip.stem)}-${String(n + 1).padStart(String(parts.length).length, '0')}.zip`);
        await pause(signal);
      }
      return `Saved ${parts.length} ZIPs.`;
    });
  }
  /** Takes files out: into a folder with their own folders, or one download after another. */
  extract(items: ZipItem[]) {
    const files = items.filter((i) => !i.folder);
    if (files.length === 1 || !pickFolder) return this.work('Taking files out', (signal) => this.each(files, signal, async (file) => { put(file, file.name); if (files.length > 1) await pause(signal); }));
    const { stem, folder } = this.subject, lost: string[] = [];
    // Only the folders below the one on screen, when all of it comes from there.
    const base = files.every((i) => i.path.startsWith(folder)) ? folder : '';
    return this.work('Taking files out', async (signal) => {
      const home = await pickFolder.call(window, { mode: 'readwrite', id: 'zip' }), taken = new Set<string>();
      let into: FileSystemDirectoryHandle | null = null, name = saveName(stem);
      for (let n = 2; !into; n++) { // never into a folder that is there already
        try { await home.getDirectoryHandle(name); name = `${saveName(stem)} ${n}`; } catch (e) {
          if ((e as Error).name === 'NotFoundError') into = await home.getDirectoryHandle(name, { create: true });
          else if ((e as Error).name === 'TypeMismatchError') name = `${saveName(stem)} ${n}`; else throw e;
        }
      }
      const at = async (path: string) => { let dir = into!; for (const part of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(saveName(part), { create: true }); return dir; };
      for (const i of items) if (i.folder && i.path.startsWith(base)) await at(i.path.slice(base.length));
      await this.each(files, signal, async (file, i) => {
        // Names that differ only in capitals are one file on most computers.
        const dot = file.name.lastIndexOf('.'), cut = dot > 0 ? dot : file.name.length, path = folderOf(i.path.slice(base.length));
        let own = file.name;
        for (let n = 2; taken.has((path + own).toLowerCase()); n++) own = `${file.name.slice(0, cut)} ${n}${file.name.slice(cut)}`;
        taken.add((path + own).toLowerCase());
        try {
          const out = await (await (await at(path)).getFileHandle(own, { create: true })).createWritable();
          await out.write(file);
          await out.close();
        } catch (e) { if ((e as Error).name === 'QuotaExceededError') throw new Error('There is not enough room on this disk.'); lost.push(i.path); }
      });
      return `Saved ${files.length - lost.length} files in the folder “${name}”.${lost.length ? ` The browser did not allow ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}.` : ''}`;
    });
  }
  /** Unpacks files to open them in the editor. */
  async unpacked(items: ZipItem[]): Promise<File[]> {
    const out: File[] = [];
    await this.work('Opening', (signal) => this.each(items, signal, (file) => { out.push(file); }));
    return out.length === items.filter((i) => !i.folder).length ? out : [];
  }
  show(item: ZipItem) {
    return this.work('Opening', (signal) => this.each([item], signal, async (file) => {
      const format = detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
      const kind = isVideo(format) ? 'video' : isSound(format) ? 'audio' : ['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'ico', 'svg'].includes(format) ? 'picture' : 'other';
      this.look = { item, kind, file: format === 'svg' ? new File([file], file.name, { type: 'image/svg+xml' }) : file };
    }));
  }
  /** Unpacks every file to see whether it is whole. */
  check(zip: ZipFile) {
    return this.work('Checking', async (signal) => {
      const bad: string[] = [], files = zip.files;
      if (files.some(shut)) throw new Error('Type the password of this ZIP first.');
      for (const [n, i] of files.entries()) {
        try { await this.each([i], signal, () => {}); } catch (e) { signal.throwIfAborted(); bad.push((e as Error).message); }
        this.part = (n + 1) / files.length;
      }
      return bad.length ? `${bad.length} of ${files.length} ${files.length === 1 ? 'file has' : 'files have'} a problem. ${bad.slice(0, 5).join(' ')}` : files.length === 1 ? 'The file is whole.' : `All ${files.length} files are whole.`;
    });
  }
  /** Works out the checksums of added files, which finding repeated ones needs. */
  sum(zip: ZipFile) {
    return this.work('Comparing', async (signal) => {
      const crcs = new Map<ZipItem, number>(), todo = zip.files.filter((i) => !i.crc && 'file' in from(i)!);
      for (const [n, i] of todo.entries()) { crcs.set(i, await crcOf((from(i) as { file: File }).file, signal)); this.part = (n + 1) / todo.length; }
      zip.note(crcs);
    });
  }
  undo() { this.chosen?.undo(); }
  redo() { this.chosen?.redo(); }
}
/** Browsers drop downloads that follow each other too closely. */
const pause = (signal: AbortSignal) => new Promise<void>((done) => { setTimeout(done, 250); signal.addEventListener('abort', () => done(), { once: true }); });
export const unsummed = (zip: ZipFile) => zip.files.some((i) => !i.crc && i.size > 0 && !!from(i) && 'file' in from(i)!);
export const zips = new Zips();
