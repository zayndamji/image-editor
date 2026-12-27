import type { Reader } from '../engine/pdf-read';
import { readRare } from '../engine/pool';
import { pictureFile } from '../engine/picture-file';
import { detectFormat, type Format } from '../lib/files';
import { exifTurn, type PageSize } from '../lib/pdf-layout';
import { isWinAnsi, offset, shownSize, toShown, toUser, type Mark, type Numbers, type Watermark } from '../lib/pdf-marks';
import { baseName, movePages, pageName, pageScale, removePages, turnPages } from '../lib/pdf-pages';
import { firstState, isUntouched, type Clean, type FormField, type Level, type PageRef, type PdfState } from '../lib/pdf-state';
import { download } from './store.svelte';
import { tabs } from './tabs.svelte';

export type PdfTool = 'images' | 'pages' | 'export' | 'compress' | 'numbers' | 'watermark' | 'annotate' | 'hide' | 'forms' | 'copy' | 'compare' | 'password';

// The PDF parts load the first time they are needed.
const reading = () => import('../engine/pdf-read');
export const writing = () => import('../engine/pdf');
const assets = () => new URL('pdfjs/', document.baseURI).href;

export interface Source { name: string; bytes: Uint8Array; password?: string; reader: Reader }

/** What is typed or chosen in the tools and not yet part of the file. */
export class Choices {
  numbers = $state<Numbers>({ position: 'bottom-center', format: 'n', start: 1, size: 11, margin: 28 });
  watermark = $state<Watermark>({ text: '', size: 72, opacity: 0.25, angle: 45, color: '#c00000' });
  level = $state<Level>('medium');
  /** What to remove on saving, chosen with nothing open. */
  clean = $state<Clean>({ metadata: false, attachments: false, scripts: false });
  password = $state('');
  again = $state('');
  /** A name given with nothing open. */
  name = $state('');
  by = $state<'every' | 'ranges'>('every');
  each = $state(1);
  ranges = $state('');
  /** Set by Remove, so that the preview goes too, until a setting is changed again. */
  hidden = $state<Partial<Record<PdfTool, boolean>>>({});
}

export class PdfFile {
  readonly id = crypto.randomUUID();
  choices = $state.raw(new Choices());
  name = $state('');
  sources = $state.raw<Source[]>([]);
  state = $state.raw<PdfState>({ pages: [] });
  /** The state that is on disk. A file made here has none until it is saved. */
  saved = $state.raw<PdfState | null>(null);
  past = $state.raw<PdfState[]>([]);
  future = $state.raw<PdfState[]>([]);
  /** The ids of the chosen pages. Choosing is not an edit, so Undo leaves it. */
  selected = $state.raw(new Set<number>());
  /** The form boxes of each opened file, once the form tool has asked for them. */
  fields = $state.raw<FormField[][] | null>(null);
  /** The answers for one opened file, in the form the reader shows. */
  answers(src: number, values = this.state.values ?? {}): [string, string | number | boolean][] {
    return Object.entries(values).filter(([key]) => key.startsWith(`${src}/`)).map(([key, value]) => {
      const name = key.slice(key.indexOf('/') + 1), field = this.fields?.[src]?.find((f) => f.name === name);
      return [name, field?.type === 'radio' ? field.options.indexOf(String(value)) : value];
    });
  }
  /** The page on screen, by its place. */
  page = $state(0);
  /** The id of the text, drawing or picture that is selected on the page. */
  picked = $state<number | null>(null);
  /** Edits with the same key in a row, such as typing, are one step to undo. */
  private key = '';
  constructor(name: string, source: Source, made: boolean) {
    this.name = name;
    this.sources = [source];
    this.state = firstState(source.reader.pages.length);
    this.saved = made ? null : this.state;
  }
  get size() { return this.sources.reduce((n, s) => n + s.bytes.length, 0); }
  get changed() { return this.state !== this.saved; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  /** Makes an edit that Undo takes back. */
  change(next: Partial<PdfState>, key = '') {
    if (!key || key !== this.key) this.past = [...this.past.slice(-199), this.state];
    this.key = key;
    this.future = [];
    this.state = { ...this.state, ...next };
  }
  private go(from: 'past' | 'future', to: 'past' | 'future') {
    const state = this[from].at(-1);
    if (!state) return;
    this.key = '';
    this[to] = [...this[to], this.state];
    this[from] = this[from].slice(0, -1);
    this.state = state;
  }
  undo() { this.go('past', 'future'); }
  redo() { this.go('future', 'past'); }
  select(ids: Iterable<number>) { this.selected = new Set(ids); }
  private arrange(pages: PageRef[]) {
    if (pages === this.state.pages) return;
    this.change({ pages });
    this.selected = new Set(pages.filter((p) => this.selected.has(p.id)).map((p) => p.id));
  }
  turn(by: number, ids = this.selected) { if (ids.size) this.arrange(turnPages(this.state.pages, ids, by)); }
  move(ids: Set<number>, to: number) { this.arrange(movePages(this.state.pages, ids, to)); }
  drop(ids: Set<number>) { this.arrange(removePages(this.state.pages, ids)); }
  /** The page on screen, with how it is shown. */
  get shown() {
    const page = this.state.pages[Math.min(this.page, this.state.pages.length - 1)], info = this.sources[page.src].reader.pages[page.index];
    const turn = (info.rotate + page.turn) % 360;
    return { page, box: info.box, turn, size: shownSize(info.box, turn) };
  }
  addMark(mark: Omit<Extract<Mark, { kind: 'text' }>, 'id'> | Omit<Extract<Mark, { kind: 'draw' }>, 'id'> | Omit<Extract<Mark, { kind: 'picture' }>, 'id'>) {
    const id = 1 + Math.max(0, ...[this.state, ...this.past, ...this.future].flatMap((s) => (s.marks ?? []).map((m) => m.id)));
    this.change({ marks: [...this.state.marks ?? [], { ...mark, id } as Mark] });
    return id;
  }
  /** Changes the words, size or colour of a placed text. */
  setMark(id: number, next: { text?: string; size?: number; color?: string }) {
    this.change({ marks: (this.state.marks ?? []).map((m) => (m.id === id && m.kind === 'text' ? { ...m, ...next } : m)) }, `${id} ${Object.keys(next)}`);
  }
  /** Moves a mark by a distance as seen on screen, in points. */
  moveMark(id: number, du: number, dv: number) {
    this.change({ marks: (this.state.marks ?? []).map((m) => {
      if (m.id !== id) return m;
      const ref = this.state.pages.find((p) => p.id === m.page)!, info = this.sources[ref.src].reader.pages[ref.index], turn = (info.rotate + ref.turn) % 360;
      const moved = (x: number, y: number) => { const [u, v] = toShown(info.box, turn, x, y); return toUser(info.box, turn, u + du, v + dv); };
      if (m.kind === 'draw') return { ...m, points: m.points.flatMap((x, i) => (i % 2 ? [] : moved(x, m.points[i + 1]))) };
      const [x, y] = moved(m.x, m.y);
      return { ...m, x, y };
    }) });
  }
  removeMark(id: number) { this.change({ marks: (this.state.marks ?? []).filter((m) => m.id !== id) }); }
  /** A box from two corners as seen on screen. */
  addCover(u0: number, v0: number, u1: number, v1: number) {
    const { page, box, turn, size } = this.shown, clamp = (v: number, most: number) => Math.max(0, Math.min(most, v));
    const [a, b] = toUser(box, turn, clamp(u0, size[0]), clamp(v0, size[1])), [c, d] = toUser(box, turn, clamp(u1, size[0]), clamp(v1, size[1]));
    const id = 1 + Math.max(0, ...[this.state, ...this.past, ...this.future].flatMap((s) => (s.covers ?? []).map((x) => x.id)));
    this.change({ covers: [...this.state.covers ?? [], { id, page: page.id, box: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)] }] });
  }
  /** Moves a box, or grows it from its lower right corner, by distances as seen. */
  moveCover(id: number, du: number, dv: number, dw: number, dh: number) {
    const { box, turn } = this.shown;
    this.change({ covers: (this.state.covers ?? []).map((c) => {
      if (c.id !== id) return c;
      const [a, b] = toShown(box, turn, c.box[0], c.box[1]), [d, e] = toShown(box, turn, c.box[2], c.box[3]);
      const left = Math.min(a, d) + du, top = Math.min(b, e) + dv, right = Math.max(left + 4, Math.max(a, d) + du + dw), bottom = Math.max(top + 4, Math.max(b, e) + dv + dh);
      const [p, q] = toUser(box, turn, left, top), [r, t] = toUser(box, turn, right, bottom);
      return { ...c, box: [Math.min(p, r), Math.min(q, t), Math.max(p, r), Math.max(q, t)] as const };
    }) });
  }
  removeCover(id: number) { this.change({ covers: (this.state.covers ?? []).filter((c) => c.id !== id) }); }
  addSource(source: Source) {
    let id = Math.max(...[this.state, ...this.past, ...this.future].flatMap((s) => s.pages.map((p) => p.id)));
    const src = this.sources.length;
    this.sources = [...this.sources, source];
    this.fields = null;
    this.change({ pages: [...this.state.pages, ...source.reader.pages.map((_, index) => ({ id: ++id, src, index, turn: 0 as const }))] });
  }
  close() { for (const s of this.sources) s.reader.close(); }
}

/** A picture waiting to become a page. */
export interface PdfImage { id: string; name: string; bytes: Uint8Array; width: number; height: number; turn: number; url: string }

async function prepare(file: File, format: Format): Promise<PdfImage> {
  let bytes = new Uint8Array(await file.arrayBuffer()), bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(new Blob([bytes])); } catch (e) {
    if (format !== 'heic' && format !== 'tiff' && format !== 'jxl') throw e;
    const raw = await readRare(format, bytes.slice().buffer);
    bitmap = await createImageBitmap(new ImageData(raw.data, raw.width, raw.height, raw.wide ? { colorSpace: 'display-p3' } : undefined));
  }
  const { width, height } = bitmap;
  const draw = (w: number, h: number) => { const c = new OffscreenCanvas(w, h); c.getContext('2d')!.drawImage(bitmap, 0, 0, w, h); return c; };
  // JPG and PNG go in as they are. The others are turned into one of the two.
  let turn = 1;
  if (format === 'jpeg') turn = exifTurn(bytes);
  else if (format !== 'png') {
    const canvas = draw(width, height), pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    let clear = false;
    for (let i = 3; i < pixels.length && !clear; i += 4) clear = pixels[i] < 255;
    const type = clear || format === 'gif' || format === 'bmp' ? 'image/png' : 'image/jpeg';
    bytes = new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.92 })).arrayBuffer());
  }
  const scale = Math.min(1, 320 / Math.max(width, height));
  const thumb = await draw(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))).convertToBlob({ type: 'image/png' });
  bitmap.close();
  return { id: crypto.randomUUID(), name: file.name || 'pasted.png', bytes, width, height, turn, url: URL.createObjectURL(thumb) };
}

/** The built-in PDF fonts have only Western European letters. Other text goes in as a picture of itself. */
async function asPicture(mark: Mark): Promise<Mark> {
  if (mark.kind !== 'text' || isWinAnsi(mark.text)) return mark;
  const lines = mark.text.split('\n'), sharp = 4, font = `${mark.size * sharp}px Helvetica, Arial, sans-serif`;
  const measure = new OffscreenCanvas(1, 1).getContext('2d')!;
  measure.font = font;
  const w = Math.ceil(Math.max(...lines.map((l) => measure.measureText(l).width))), h = Math.ceil(mark.size * sharp * (1.2 * lines.length + 0.1));
  const canvas = new OffscreenCanvas(w, h), context = canvas.getContext('2d')!;
  context.font = font; context.fillStyle = mark.color;
  lines.forEach((line, i) => context.fillText(line, 0, mark.size * sharp * (1 + 1.2 * i)));
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  const [x, y] = offset(mark.x, mark.y, mark.turn, w / sharp / 2, mark.size - h / sharp / 2);
  return { id: mark.id, page: mark.page, kind: 'picture', x, y, w: w / sharp, h: h / sharp, turn: mark.turn, bytes };
}

/** A picture of each page with a box on it, unturned, with the boxes painted black. It takes the page's place in the file. */
async function paintCovered(file: PdfFile, state: PdfState, signal?: AbortSignal): Promise<Record<number, Uint8Array>> {
  const pictures: Record<number, Uint8Array> = {}, canvas = new OffscreenCanvas(1, 1);
  for (const page of state.pages) {
    const covers = state.covers?.filter((c) => c.page === page.id);
    if (!covers?.length) continue;
    signal?.throwIfAborted();
    const { reader } = file.sources[page.src], { box: [x0, y0, x1, y1], rotate } = reader.pages[page.index];
    await reader.fill(file.answers(page.src, state.values ?? {}));
    await reader.draw(page.index, canvas, pageScale(x1 - x0, y1 - y0, 200), (360 - rotate) % 360).done;
    const context = canvas.getContext('2d')!, k = canvas.width / (x1 - x0);
    context.fillStyle = '#000';
    for (const { box: [a, b, c, d] } of covers) {
      const left = Math.floor((a - x0) * k), top = Math.floor((y1 - d) * k);
      context.fillRect(left, top, Math.ceil((c - x0) * k) - left, Math.ceil((y1 - b) * k) - top);
    }
    const blob = await pictureFile(canvas, 'A page is too large to redact in this browser.', 'image/jpeg', 0.9);
    pictures[page.id] = new Uint8Array(await blob.arrayBuffer());
  }
  canvas.width = canvas.height = 0;
  return pictures;
}

/** A locked file waiting for its password. */
export interface Waiting { id: string; name: string; bytes: Uint8Array; wrong: boolean; show: boolean }

class Pdfs {
  locked = $state.raw<Waiting[]>([]);
  items = $state.raw<PdfFile[]>([]);
  chosen = $state.raw<PdfFile | null>(null);
  /** The choices made with nothing open, for the first file. */
  next = $state.raw(new Choices());
  tool = $state<PdfTool>('pages');
  images = $state.raw<PdfImage[]>([]);
  imagePage = $state<{ size: PageSize; margin: number }>({ size: 'a4', margin: 36 });
  picture = $state({ type: 'png' as 'png' | 'jpeg', dpi: 150, which: 'all' as 'all' | 'one' | 'selected', page: 1 });
  pen = $state({ mode: 'text' as 'text' | 'draw' | 'picture', text: '', size: 16, color: '#1a1a1a', width: 2, pictureWidth: 160, picture: null as { name: string; bytes: Uint8Array; width: number; height: number } | null });
  /** What is being worked on, in words, or nothing. */
  busy = $state('');
  private stopper: AbortController | null = null;
  /** Stops what `busy` names. Nothing is saved or changed. */
  stop() { this.stopper?.abort(); }
  /** Work that can be stopped. Only one at a time. */
  private async work(name: string, job: (signal: AbortSignal) => Promise<void>) {
    const stopper = this.stopper = new AbortController();
    this.busy = name;
    try { await job(stopper.signal); } catch (e) { if (!stopper.signal.aborted) throw e; } finally { if (this.stopper === stopper) { this.stopper = null; this.busy = ''; } }
  }
  /** Counts up when everything is closed, so that work still running gives up. */
  private session = 0;

  /** The choices of the file on screen, or those for the first one. */
  get choices() { return this.chosen?.choices ?? this.next; }
  private take(file: PdfFile) {
    const plan = file.choices = this.next;
    this.next = new Choices();
    if (plan.name.trim()) file.name = plan.name;
    if (Object.values(plan.clean).some(Boolean)) file.change({ clean: $state.snapshot(plan.clean) });
  }
  private add(file: PdfFile, show: boolean) {
    if (!this.items.length) this.take(file);
    this.items = [...this.items, file];
    if (!this.chosen || show) this.chosen = file;
    if (this.tool === 'images') this.tool = 'pages';
  }
  private async read(name: string, bytes: Uint8Array, password?: string): Promise<Source> {
    const { readPdf } = await reading();
    return { name, bytes, password, reader: await readPdf(bytes, assets(), password) };
  }
  /** Opens one file. Returns what went wrong, or nothing. */
  async open(file: File, show: boolean): Promise<string> {
    const session = this.session, name = file.name || 'pasted.pdf';
    try {
      const source = await this.read(name, new Uint8Array(await file.arrayBuffer()));
      if (session !== this.session) source.reader.close(); else this.add(new PdfFile(name, source, false), show);
    } catch (e) {
      if (session !== this.session) return '';
      const { Locked } = await reading();
      if (!(e instanceof Locked)) return `${name}: ${e instanceof Error ? e.message : 'This PDF could not be opened.'}`;
      this.locked = [...this.locked, { id: crypto.randomUUID(), name, bytes: new Uint8Array(await file.arrayBuffer()), wrong: false, show }];
    }
    return '';
  }
  async unlock(id: string, password: string) {
    const session = this.session, waiting = this.locked.find((w) => w.id === id);
    if (!waiting) return;
    try {
      const source = await this.read(waiting.name, waiting.bytes, password);
      if (session !== this.session || !this.locked.some((w) => w.id === id)) return source.reader.close();
      this.forget(id);
      this.add(new PdfFile(waiting.name, source, false), true);
    } catch (e) {
      const { Locked } = await reading();
      if (e instanceof Locked) this.locked = this.locked.map((w) => (w.id === id ? { ...w, wrong: true } : w));
      else { this.forget(id); tabs.message = `${waiting.name}: ${e instanceof Error ? e.message : 'This PDF could not be opened.'}`; }
    }
  }
  forget(id: string) { this.locked = this.locked.filter((w) => w.id !== id); }
  async addImages(files: File[]): Promise<string> {
    const session = this.session, failed: string[] = [];
    this.tool = 'images';
    for (const file of files) {
      try {
        const image = await prepare(file, detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer())));
        if (session !== this.session) URL.revokeObjectURL(image.url); else this.images = [...this.images, image];
      } catch { failed.push(`${file.name} is not a picture this browser can read.`); }
    }
    return failed.join(' ');
  }
  moveImage(id: string, to: number) {
    const images = [...this.images], from = images.findIndex((i) => i.id === id);
    if (from < 0 || to < 0 || to >= images.length) return;
    images.splice(to, 0, ...images.splice(from, 1));
    this.images = images;
  }
  removeImage(id: string) {
    for (const i of this.images) if (i.id === id) URL.revokeObjectURL(i.url);
    this.images = this.images.filter((i) => i.id !== id);
  }
  async makeFromImages() {
    const session = this.session;
    await this.work('Making the PDF', async (signal) => {
      const pictures = this.images.map(({ bytes, width, height, turn }) => ({ bytes, width, height, turn }));
      const bytes = await (await writing()).writePdfUntil(signal, 'imagesToPdf', pictures, $state.snapshot(this.imagePage));
      const source = await this.read('images.pdf', bytes);
      if (session !== this.session || signal.aborted) return source.reader.close();
      for (const i of [...this.images]) this.removeImage(i.id);
      this.add(new PdfFile(source.name, source, true), true);
    });
  }

  remove(file: PdfFile) {
    const at = this.items.indexOf(file);
    if (file === this.chosen) this.chosen = this.items[at + 1] ?? this.items[at - 1] ?? null;
    this.items = this.items.filter((i) => i !== file);
    file.close();
  }
  /** The picture to sign or stamp with. */
  async pickPicture(file: File): Promise<string> {
    const session = this.session;
    try {
      const made = await prepare(file, detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer())));
      URL.revokeObjectURL(made.url);
      if (session !== this.session) return '';
      let { bytes, width, height } = made;
      // A turned photo is drawn upright, because a mark has no turn of its own.
      if (made.turn !== 1) {
        const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>])), canvas = new OffscreenCanvas(width, height);
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
        bitmap.close();
        bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      }
      this.pen.picture = { name: made.name, bytes, width, height };
      return '';
    } catch { return `${file.name} is not a picture this browser can read.`; }
  }
  /** Puts the text or picture at a place on the page, as seen, or in its middle. */
  place(file: PdfFile, u?: number, v?: number) {
    const { page, box, turn, size } = file.shown, pen = this.pen;
    if (pen.mode === 'text' && pen.text.trim()) {
      const text = pen.text.trimEnd(), points = Math.max(4, pen.size || 16);
      // Clicking marks where the first line's middle starts.
      const [x, y] = toUser(box, turn, u ?? size[0] * 0.3, (v ?? size[1] / 2) + points * 0.35);
      file.picked = file.addMark({ kind: 'text', page: page.id, x, y, turn, text, size: points, color: pen.color });
    } else if (pen.mode === 'picture' && pen.picture) {
      const w = Math.max(10, pen.pictureWidth || 160), h = w * pen.picture.height / pen.picture.width;
      const [x, y] = toUser(box, turn, u ?? size[0] / 2, v ?? size[1] / 2);
      file.picked = file.addMark({ kind: 'picture', page: page.id, x, y, w, h, turn, bytes: pen.picture.bytes });
    }
  }
  addLine(file: PdfFile, shown: number[]) {
    const { page, box, turn } = file.shown;
    const points = shown.flatMap((u, i) => (i % 2 ? [] : toUser(box, turn, u, shown[i + 1]))).map((n) => Math.round(n * 100) / 100);
    file.addMark({ kind: 'draw', page: page.id, points, width: this.pen.width, color: this.pen.color });
  }
  closeAll() {
    this.session++;
    this.locked = [];
    this.next = new Choices();
    this.pen.picture = null;
    this.pen.text = '';
    for (const f of [...this.items]) this.remove(f);
    for (const i of [...this.images]) this.removeImage(i.id);
  }
  get changed() { return this.images.length > 0 || this.items.some((f) => f.saved === null || (f.changed && f.canUndo)); }
  undo() { this.chosen?.undo(); }
  redo() { this.chosen?.redo(); }
  async addPages(file: PdfFile, added: File[]): Promise<string> {
    const session = this.session, failed: string[] = [];
    for (const one of added) {
      try {
        const source = await this.read(one.name, new Uint8Array(await one.arrayBuffer()));
        if (session !== this.session || !this.items.includes(file)) source.reader.close(); else file.addSource(source);
      } catch (e) {
        const { Locked } = await reading();
        failed.push(e instanceof Locked ? `${one.name} is locked. Open it on its own, remove its password, save it, then add it.` : `${one.name}: ${e instanceof Error ? e.message : 'This PDF could not be opened.'}`);
      }
    }
    return failed.join(' ');
  }
  /** Reads the file as it would be saved, to show or draw it. The caller closes it. */
  private async reopen(file: PdfFile, state = file.state): Promise<Reader> {
    const password = (state.password ?? file.sources[0].password) || undefined;
    return (await this.read(file.name, await this.output(file, state), password)).reader;
  }
  /** For reading the file as it would be saved. Close it when done, which leaves the open file alone. */
  async asSaved(file: PdfFile): Promise<{ reader: Reader; close: () => void }> {
    const { reader } = file.sources[0];
    if (isUntouched(file.state, reader.pages.length)) return { reader, close: () => {} };
    const made = await this.reopen(file);
    return { reader: made, close: () => made.close() };
  }
  /** The file as it would be saved. */
  async output(file: PdfFile, state = file.state, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
    if (isUntouched(state, file.sources[0].reader.pages.length)) return file.sources[0].bytes.slice() as Uint8Array<ArrayBuffer>;
    const sources = file.sources.map(({ bytes, password }) => ({ bytes, password }));
    const marks = state.marks && await Promise.all(state.marks.map(asPicture));
    const made = await (await writing()).writePdfUntil(signal, 'build', sources, { ...state, marks }, await paintCovered(file, state, signal));
    // Compressing alone never makes a file larger.
    const plain = isUntouched({ ...state, compress: null }, file.sources[0].reader.pages.length);
    return plain && made.length >= sources[0].bytes.length ? sources[0].bytes.slice() as Uint8Array<ArrayBuffer> : made;
  }
  async loadFields(file: PdfFile) {
    if (file.fields) return;
    const session = this.session, { writePdf } = await writing();
    const fields = await Promise.all(file.sources.map(({ bytes, password }) => writePdf('formFields', { bytes, password })));
    if (session === this.session) file.fields = fields;
  }
  /** The words of the chosen pages, by place, as they would be saved: nothing under a box is in them. */
  async text(file: PdfFile, places: number[]): Promise<string> {
    const state = file.state, own = isUntouched(state, file.sources[0].reader.pages.length);
    const reader = own ? file.sources[0].reader : await this.reopen(file, state);
    try {
      const parts: string[] = [];
      for (const at of places) parts.push(await reader.text(at));
      return parts.join('\n\n').trim();
    } finally { if (!own) reader.close(); }
  }
  async saveSelected(file: PdfFile) {
    await this.work('Saving', async (signal) => {
      const pages = file.state.pages.filter((p) => file.selected.has(p.id));
      this.put(new Blob([await this.output(file, { ...file.state, pages }, signal)], { type: 'application/pdf' }), `${baseName(file.name)}-pages.pdf`);
    });
  }
  /** One file for each group of page places, all in a zip. */
  async split(file: PdfFile, groups: number[][]) {
    const session = this.session, state = file.state, files: Record<string, Uint8Array> = {};
    await this.work('Splitting', async (signal) => {
      for (const [i, group] of groups.entries()) {
        this.busy = `File ${i + 1} of ${groups.length}`;
        files[pageName(file.name, i + 1, groups.length, 'pdf').replace('-page-', '-part-')] = await this.output(file, { ...state, pages: group.map((at) => state.pages[at]) }, signal);
        if (session !== this.session) return;
      }
      const { zipSync } = await import('fflate');
      this.put(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), `${baseName(file.name)}-split.zip`);
    });
  }
  private put(data: Blob, name: string) {
    const url = URL.createObjectURL(data);
    download(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  async save() {
    const file = this.chosen;
    if (!file || this.busy) return;
    const state = file.state;
    await this.work('Saving', async (signal) => {
      this.put(new Blob([await this.output(file, state, signal)], { type: 'application/pdf' }), `${baseName(file.name)}.pdf`);
      file.saved = state;
    }).catch((e) => { tabs.message = `The PDF could not be saved. ${e instanceof Error ? e.message : ''}`; });
  }
  /** Draws pages of the edited file and saves them as pictures, several in a zip. */
  async savePictures(file: PdfFile) {
    const session = this.session, { type, dpi, which, page } = this.picture, extension = type === 'png' ? 'png' : 'jpg';
    let reader: Reader | null = null;
    await this.work('Making pictures', async (signal) => {
      reader = await this.reopen(file);
      const total = reader.pages.length, wanted = which === 'one' ? [page - 1] : reader.pages.map((_, i) => i).filter((i) => which === 'all' || file.selected.has(file.state.pages[i].id));
      const made: [string, Blob][] = [], canvas = new OffscreenCanvas(1, 1);
      for (const i of wanted) {
        if (session !== this.session) return;
        signal.throwIfAborted();
        this.busy = `Page ${made.length + 1} of ${wanted.length}`;
        const { box: [x0, y0, x1, y1] } = reader.pages[i];
        await reader.draw(i, canvas, pageScale(x1 - x0, y1 - y0, dpi)).done;
        const blob = await pictureFile(canvas, 'A page is too large for this browser. Try a lower resolution.', `image/${type}`, 0.92);
        made.push([pageName(file.name, i + 1, total, extension), blob]);
      }
      canvas.width = canvas.height = 0;
      if (made.length === 1) return this.put(made[0][1], made[0][0]);
      const { zipSync } = await import('fflate');
      const entries = await Promise.all(made.map(async ([name, blob]) => [name, new Uint8Array(await blob.arrayBuffer())] as const));
      this.put(new Blob([zipSync(Object.fromEntries(entries), { level: 0 })], { type: 'application/zip' }), `${baseName(file.name)}-pages.zip`);
    }).finally(() => reader?.close());
  }
}
export const pdfs = new Pdfs();
