import { zip } from 'fflate';
import { cancel, Cancelled, encode, readRare } from '../engine/pool';
import { countFrames } from '../engine/source';
import type { EncodeResult } from '../engine/protocol';
import { defaultDoc, defaultSettings, isUntouched, type Doc, type Settings } from '../lib/doc';
import { detectFormat, formatName, outputName, sameFormat, uniqueNames, type Format, type Output } from '../lib/files';
import type { ToolId } from './tools';

export class Item {
  readonly id = crypto.randomUUID();
  /** The applied edits. */
  doc = $state.raw<Doc>(defaultDoc);
  /** The compression the person asked for, or null for a plain high-quality save. */
  output = $state.raw<Settings | null>(null);
  result = $state.raw<Result | null>(null);
  working = $state(false);
  error = $state('');
  private job: { doc: Doc; output: Settings | null; promise: Promise<Result | null> } | null = null;
  constructor(
    readonly name: string, readonly size: number, readonly format: Format, readonly source: Blob, readonly original: Blob,
    readonly w: number, readonly h: number, readonly thumb: string, readonly frames: number,
  ) {}

  /** The file made from the current edits and compression, if there is one. */
  get current() { const r = this.result; return r && r.doc === this.doc && r.output === this.output ? r : null; }
  get edited() { return !isUntouched(this.doc); }
  get changed() { return this.edited || this.output !== null; }

  /** Makes the file, unless it is already made or being made. */
  make(urgent: boolean): Promise<Result | null> {
    if (this.current) return Promise.resolve(this.current);
    const { doc, output } = this;
    if (this.job?.doc === doc && this.job.output === output) return this.job.promise;
    this.working = true;
    this.error = '';
    const settings = output ?? plain(this), to = outputOf(this, settings);
    const promise = encode(this.id, { from: this, to, doc, settings, limit: settings.neverLarger && output && to !== this.format && isUntouched(doc) ? this.size : null }, urgent).then((data) => {
      if (this.job?.promise !== promise) return null;
      if (this.result) URL.revokeObjectURL(this.result.url);
      return (this.result = { data, url: URL.createObjectURL(data.blob), name: outputName(this.name, to), to, doc, output });
    }, (e) => {
      if (this.job?.promise === promise && !(e instanceof Cancelled)) this.error = (e as Error).message;
      return null;
    }).finally(() => {
      if (this.job?.promise !== promise) return;
      this.working = false;
      this.job = null;
    });
    this.job = { doc, output, promise };
    return promise;
  }
  /** Stops work that no longer matches the edits. */
  settle() {
    if (!this.job || (this.job.doc === this.doc && this.job.output === this.output)) return;
    this.job = null;
    this.working = false;
    cancel(this.id);
  }
}
export interface Result { data: EncodeResult; url: string; name: string; to: Output; doc: Doc; output: Settings | null }
interface State { doc: Doc; output: Settings | null }
type Snapshot = Map<string, State>;

export const outputOf = (item: Item, s: Settings): Output => (s.format === 'same' ? sameFormat(item.format) : s.format);
/** For saving without compressing: the same format, close to the original. */
const plain = (item: Item): Settings => ({ ...defaultSettings, format: 'same', quality: 92, lossless: sameFormat(item.format) === 'png' });

function savedSettings(): Settings {
  try { return { ...defaultSettings, ...JSON.parse(localStorage.getItem('compress') ?? '{}') }; } catch { return defaultSettings; }
}

class Editor {
  items = $state.raw<Item[]>([]);
  private chosen = $state.raw<Item | null>(null);
  private open_ = $state<ToolId>('compress');
  settings = $state.raw<Settings>(savedSettings());
  pieces = $state.raw({ columns: 3, rows: 3 });
  message = $state('');
  opening = $state(0);
  past = $state.raw<Snapshot[]>([]);
  future = $state.raw<Snapshot[]>([]);
  /**
   * Edits being tried out in the open tool, for every image. They show in the preview only. Apply makes
   * them real for one image or all.
   */
  draft = $state.raw<Map<string, Doc> | null>(null);
  /** A draft that was left without applying, kept so it can still be applied. */
  left = $state.raw<{ tool: ToolId; item: Item; draft: Map<string, Doc> } | null>(null);
  private steps = $state.raw<(Map<string, Doc> | null)[]>([]);
  private lastEdit = { label: '', at: 0 };

  get selected() { return this.chosen; }
  set selected(item: Item | null) { if (item !== this.chosen) this.leave(); this.chosen = item; }
  get tool() { return this.open_; }
  set tool(id: ToolId) { if (id !== this.open_) this.leave(); this.open_ = id; }
  private leave() {
    this.left = this.draft && this.chosen ? { tool: this.open_, item: this.chosen, draft: this.draft } : null;
    this.discard();
  }

  /** What the image looks like now, including edits being tried out. */
  view(item: Item): Doc { return this.draft?.get(item.id) ?? item.doc; }

  /** Opens files and returns the images that worked. `show` selects the first of them. */
  async open(files: Iterable<File>, show = false): Promise<Item[]> {
    this.message = '';
    const failed: string[] = [], opened: Item[] = [];
    for (const file of files) {
      this.opening++;
      try {
        const item = await read(file);
        this.items = [...this.items, item];
        if (!this.chosen || (show && !opened.length)) this.selected = item;
        opened.push(item);
      } catch (e) {
        failed.push(e instanceof Error ? e.message : String(e));
      } finally { this.opening--; }
    }
    this.message = failed.join(' ');
    return opened;
  }

  remove(item: Item) {
    cancel(item.id);
    const at = this.items.indexOf(item);
    this.items = this.items.filter((i) => i !== item);
    if (this.chosen === item) { this.selected = this.items[Math.min(at, this.items.length - 1)] ?? null; this.left = null; }
    if (this.left?.item === item) this.left = null;
    URL.revokeObjectURL(item.thumb);
    if (item.result) URL.revokeObjectURL(item.result.url);
  }

  /** Tries out a change. Quick repeats of one label undo as one step. */
  edit(label: string, change: (doc: Doc, item: Item) => Doc) {
    if (!this.chosen) return;
    const now = Date.now();
    if (!this.draft || label !== this.lastEdit.label || now - this.lastEdit.at > 800) this.steps = [...this.steps.slice(-99), this.draft];
    this.lastEdit = { label, at: now };
    this.left = null;
    this.draft = new Map(this.items.map((i) => [i.id, change(this.view(i), i)]));
  }
  discard() {
    this.draft = null;
    this.steps = [];
    this.lastEdit = { label: '', at: 0 };
  }
  apply(all = false) {
    const { draft } = this;
    if (!draft || !this.chosen) return;
    const only = this.chosen;
    this.discard();
    this.change(() => { for (const i of all ? this.items : [only]) i.doc = draft.get(i.id) ?? i.doc; });
  }
  /** Applies the draft that was left behind. */
  applyLeft() {
    const { left } = this;
    this.left = null;
    if (left) this.change(() => { left.item.doc = left.draft.get(left.item.id) ?? left.item.doc; });
  }
  /** Changes applied edits or compression, as one step that can be undone. */
  change(run: () => void) {
    this.past = [...this.past.slice(-99), this.snapshot()];
    this.future = [];
    run();
    for (const i of this.items) i.settle();
  }

  private snapshot(): Snapshot { return new Map(this.items.map((i) => [i.id, { doc: i.doc, output: i.output }])); }
  private step(from: 'past' | 'future', to: 'past' | 'future') {
    const snap = this[from].at(-1);
    if (!snap) return;
    this[to] = [...this[to], this.snapshot()];
    this[from] = this[from].slice(0, -1);
    for (const item of this.items) {
      const s = snap.get(item.id);
      if (s) { item.doc = s.doc; item.output = s.output; }
      item.settle();
    }
  }
  /** Takes back the last try-out change first, then applied ones. */
  undo() {
    if (!this.draft) return this.step('past', 'future');
    const last = this.steps.at(-1) ?? null, steps = this.steps.slice(0, -1);
    this.discard();
    this.draft = last;
    this.steps = steps;
  }
  redo() { if (!this.draft) this.step('future', 'past'); }
  get canUndo() { return !!this.draft || this.past.length > 0; }

  set(change: Partial<Settings>) {
    this.settings = { ...this.settings, ...change };
    try { localStorage.setItem('compress', JSON.stringify(this.settings)); } catch { /* not kept, still works */ }
  }
  /** Compresses with the settings on screen. Runs only when asked. */
  compress(all: boolean) {
    const { settings } = this, items = all ? this.items : this.chosen ? [this.chosen] : [];
    this.change(() => { for (const i of items) i.output = settings; });
    for (const i of items) void i.make(i === this.chosen);
  }

  async save() {
    const item = this.chosen;
    if (!item || this.draft) return;
    const r = await item.make(true);
    if (r) download(r.url, r.name);
  }
  /** Images that were not changed go into the zip as they are. */
  async saveAll() {
    if (this.draft) return;
    const made = (await Promise.all(this.items.map(async (i) => {
      if (!i.changed) return { name: i.name, blob: i.original };
      const r = await i.make(false);
      return r && { name: r.name, blob: r.data.blob };
    }))).filter((m) => m !== null);
    const names = uniqueNames(made.map((m) => m.name)), lost = this.items.length - made.length;
    if (lost) this.message = `${lost} of the images could not be made, so the zip leaves them out.`;
    this.saveZip(await Promise.all(made.map(async (m, n) => ({ name: names[n], data: new Uint8Array(await m.blob.arrayBuffer()) }))), 'images.zip');
  }
  saveZip(files: { name: string; data: Uint8Array }[], name: string) {
    zip(Object.fromEntries(files.map((f) => [f.name, [f.data, { level: 0 }] as const])), (error, data) => {
      if (error) { this.message = 'The zip file could not be made.'; return; }
      const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      download(url, name);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  }
}

function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

async function read(file: File): Promise<Item> {
  const format = detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  let source: Blob = file;
  if (format === 'svg') source = await drawSvg(file);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(source); } catch {
    if (format === 'heic' || format === 'tiff') {
      try { source = await convertRare(file, format); } catch (e) { throw new Error(`${file.name}: ${(e as Error).message}`); }
      return finish(file, format, source, await createImageBitmap(source));
    }
    throw new Error(format === 'other' ? `${file.name} is not an image this editor can open.`
      : format === 'jxl' ? `This browser can't open ${formatName[format]} files (${file.name}). Safari can.`
      : `${file.name} is damaged or too large to open.`);
  }
  return finish(file, format, source, bitmap);
}

async function finish(file: File, format: Format, source: Blob, bitmap: ImageBitmap): Promise<Item> {
  const k = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * k));
  c.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  const small = await new Promise<Blob | null>((r) => c.toBlob(r));
  const item = new Item(file.name || 'pasted.png', file.size, format, source, file, bitmap.width, bitmap.height, small ? URL.createObjectURL(small) : '', await countFrames(source, format));
  bitmap.close();
  return item;
}

/** Turns a file most browsers can't show into a PNG they can. */
async function convertRare(file: File, format: 'heic' | 'tiff'): Promise<Blob> {
  const { data, width, height, wide } = await readRare(format, await file.arrayBuffer()), c = document.createElement('canvas');
  c.width = width; c.height = height;
  c.getContext('2d')!.putImageData(new ImageData(data, width, height, { colorSpace: wide ? 'display-p3' : 'srgb' }), 0, 0);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The image is too large to open.')))));
}

/** Workers can't draw SVG, so it becomes pixels here, at least 1024 on its longest side. */
async function drawSvg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' })), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024, k = Math.max(1, 1024 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error())), 'image/png'));
  } catch { throw new Error(`${file.name} could not be drawn.`); } finally { URL.revokeObjectURL(url); }
}

export const editor = new Editor();
