import { zip } from 'fflate';
import { cancel, Cancelled, encode } from '../engine/pool';
import type { EncodeResult } from '../engine/protocol';
import { defaultDoc, defaultSettings, type Doc, type Settings } from '../lib/doc';
import { detectFormat, formatName, outputName, sameFormat, uniqueNames, type Format } from '../lib/files';
import type { ToolId } from './tools';

export class Item {
  readonly id = crypto.randomUUID();
  doc = $state.raw<Doc>(defaultDoc);
  result = $state.raw<{ data: EncodeResult; url: string; name: string } | null>(null);
  working = $state(true);
  error = $state('');
  made: unknown[] = [];
  constructor(
    readonly name: string, readonly size: number, readonly format: Format, readonly source: Blob,
    readonly w: number, readonly h: number, readonly thumb: string,
  ) {}
}
type Snapshot = Map<string, Doc>;

function savedSettings(): Settings {
  try { return { ...defaultSettings, ...JSON.parse(localStorage.getItem('settings') ?? '{}') }; } catch { return defaultSettings; }
}

class Editor {
  items = $state.raw<Item[]>([]);
  selected = $state.raw<Item | null>(null);
  settings = $state.raw<Settings>(savedSettings());
  tool = $state<ToolId>('compress');
  everyImage = $state(false);
  message = $state('');
  opening = $state(0);
  past = $state.raw<Snapshot[]>([]);
  future = $state.raw<Snapshot[]>([]);
  private lastEdit = { label: '', at: 0 };
  private timer = 0;

  async open(files: Iterable<File>) {
    this.message = '';
    const failed: string[] = [];
    for (const file of files) {
      this.opening++;
      try {
        const item = await read(file);
        this.items = [...this.items, item];
        this.selected ??= item;
        this.update(0);
      } catch (e) {
        failed.push(e instanceof Error ? e.message : String(e));
      } finally { this.opening--; }
    }
    this.message = failed.join(' ');
  }

  remove(item: Item) {
    cancel(item.id);
    const at = this.items.indexOf(item);
    this.items = this.items.filter((i) => i !== item);
    if (this.selected === item) this.selected = this.items[Math.min(at, this.items.length - 1)] ?? null;
    URL.revokeObjectURL(item.thumb);
    if (item.result) URL.revokeObjectURL(item.result.url);
  }

  /** Changes the selected image, or all of them. Quick repeats of one label undo as one step. */
  edit(label: string, change: (doc: Doc, item: Item) => Doc) {
    if (!this.selected) return;
    const now = Date.now();
    if (label !== this.lastEdit.label || now - this.lastEdit.at > 800) {
      this.past = [...this.past.slice(-99), this.snapshot()];
      this.future = [];
    }
    this.lastEdit = { label, at: now };
    for (const item of this.everyImage ? this.items : [this.selected]) item.doc = change(item.doc, item);
    this.update();
  }
  private snapshot(): Snapshot { return new Map(this.items.map((i) => [i.id, i.doc])); }
  private step(from: 'past' | 'future', to: 'past' | 'future') {
    const snap = this[from].at(-1);
    if (!snap) return;
    this[to] = [...this[to], this.snapshot()];
    this[from] = this[from].slice(0, -1);
    this.lastEdit = { label: '', at: 0 };
    for (const item of this.items) item.doc = snap.get(item.id) ?? item.doc;
    this.update(0);
  }
  undo() { this.step('past', 'future'); }
  redo() { this.step('future', 'past'); }

  set(change: Partial<Settings>) {
    this.settings = { ...this.settings, ...change };
    try { localStorage.setItem('settings', JSON.stringify(this.settings)); } catch { /* not kept, still works */ }
    this.update();
  }

  /** Makes new output files for images whose edits or settings changed. */
  update(delay = 250) {
    for (const item of this.items) if (item.made[0] !== item.doc || item.made[1] !== this.settings) item.working = true;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      for (const item of this.items) if (item.made[0] !== item.doc || item.made[1] !== this.settings) void this.make(item);
    }, delay);
  }
  private async make(item: Item) {
    const { doc } = item, { settings } = this;
    item.made = [doc, settings];
    const to = settings.format === 'same' ? sameFormat(item.format) : settings.format;
    try {
      const data = await encode(item.id, { source: item.source, from: item.format, to, doc, settings }, item === this.selected);
      if (item.made[0] !== doc || item.made[1] !== settings) return;
      if (item.result) URL.revokeObjectURL(item.result.url);
      item.result = { data, url: URL.createObjectURL(data.blob), name: outputName(item.name, to) };
      item.error = '';
      item.working = false;
    } catch (e) {
      if (e instanceof Cancelled || item.made[0] !== doc || item.made[1] !== settings) return;
      item.error = (e as Error).message;
      item.working = false;
    }
  }

  get ready() { return this.items.length > 0 && this.items.every((i) => !i.working); }

  save(item = this.selected) {
    if (item?.result && !item.working) download(item.result.url, item.result.name);
  }
  async saveAll() {
    const done = this.items.filter((i) => i.result && !i.error), names = uniqueNames(done.map((i) => i.result!.name));
    const files: Record<string, [Uint8Array, { level: 0 }]> = {};
    for (const [n, item] of done.entries()) files[names[n]] = [new Uint8Array(await item.result!.data.blob.arrayBuffer()), { level: 0 }];
    zip(files, (error, data) => {
      if (error) { this.message = 'The zip file could not be made.'; return; }
      const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      download(url, 'images.zip');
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
    throw new Error(format === 'other' ? `${file.name} is not an image this editor can open.`
      : format === 'heic' || format === 'tiff' || format === 'jxl' ? `This browser can't open ${formatName[format]} files (${file.name}). Safari can.`
      : `${file.name} is damaged or too large to open.`);
  }
  const k = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * k));
  c.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  const small = await new Promise<Blob | null>((r) => c.toBlob(r));
  const item = new Item(file.name || 'pasted.png', file.size, format, source, bitmap.width, bitmap.height, small ? URL.createObjectURL(small) : '');
  bitmap.close();
  return item;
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
