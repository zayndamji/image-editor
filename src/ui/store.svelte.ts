import { zip } from 'fflate';
import { cancel, Cancelled, encode, readRare, releaseEncoders } from '../engine/pool';
import { countFrames } from '../engine/source';
import { releaseFonts } from '../engine/fontfile';
import type { EncodeResult } from '../engine/protocol';
import { upscaleImage, type Upscaled } from '../engine/upscale';
import { drawn, pictureFile } from '../engine/picture-file';
import { fitQuality, kindOf, resolve, share } from '../lib/asked';
import { carry } from '../lib/carry';
import { converts, defaultDoc, defaultSettings, isUntouched, sameAsked, shrinks, type Doc, type HideBox, type Mark, type Settings } from '../lib/doc';
import { fileName, fillName } from '../lib/names';
import { applyRecipe, readRecipes, type Recipe } from '../lib/recipes';
import { layout } from '../lib/layout';
import { detectFormat, formatName, isVideo, outputName, sameFormat, uniqueNames, type Format, type Output, type VideoFormat } from '../lib/files';
import type { Area } from '../lib/area';
import type { Pieces } from '../lib/cuts';
import type { Stroke } from '../lib/retouch';
import { keepsKind } from '../lib/keeps-kind';
import { movePlaces } from '../lib/places';
import type { Histogram } from '../lib/histogram';
import { covers, noUpscale, tooLarge, wanted, type Wanted } from '../lib/upscale';
import { oldCodec, onlySound } from '../engine/video-protocol';
import { defaultVideoSettings, type VideoInfo } from '../lib/video';
import { remember } from './remember.svelte';
import { tabs } from './tabs.svelte';
import { codes } from './codes-state.svelte';
import { findPreview, withOrientation } from '../lib/raw';
import type { ToolId } from './tools';

/** The video part of the engine is large, so it loads with the first video. */
export const videoEngine = () => import('../engine/video').catch(() => { throw new Error('The video tools could not be loaded. Connect to the internet once, then reload.'); });

let lastUsed: Settings = savedSettings();

export class Item {
  readonly id = crypto.randomUUID();
  /** Stands in for a file until one is open, so that every tool's options can be seen and set. It has no picture. */
  blank = false;
  /** The applied edits. */
  doc = $state.raw<Doc>(defaultDoc);
  /** The compression the person asked for, or null for a plain high-quality save. */
  output = $state.raw<Settings | null>(null);
  /** The format and quality on screen for this file. Each file has its own, and starts with those last used. */
  settings = $state.raw<Settings>(lastUsed);
  /** The options as far as they were chosen for this file. Until then it keeps its kind and quality. */
  get asks(): Settings { return this.output ? this.settings : { ...this.settings, convert: false, smaller: false }; }
  result = $state.raw<Result | null>(null);
  working = $state(false);
  error = $state('');
  /** The last upscaled part. Large, so only the image on screen keeps it. */
  made = $state.raw<Upscaled | null>(null);
  upscaling = $state(false);
  /** How far a video or the upscaler is, from 0 to 1. */
  progress = $state(0);
  /** A few seconds compressed to try the settings: the file, where it starts in the result, and how large all of it would be. */
  trial = $state.raw<{ url: string; doc: Doc; settings: string; from: number; seconds: number; size: number; whole: number } | null>(null);
  setTrial(trial: Item['trial']) { if (this.trial) URL.revokeObjectURL(this.trial.url); this.trial = trial; }
  /** The trial, while edits and settings are still those it was made with. */
  get tried() { const t = this.trial; return t && t.doc === this.doc && t.settings === JSON.stringify(this.settings) ? t : null; }
  /** Where a video is paused or playing, in seconds. */
  time = $state(0);
  /** How many pages, pictures or layers the file holds, when known. */
  several = 0;
  /** A name typed for this file, used in place of the pattern when it is saved. */
  saveAs = $state('');
  /** Made here, for example by joining, so it can be saved without further edits. */
  fresh = $state(false);
  private job: { doc: Doc; output: Settings | null; promise: Promise<Result | null>; stop: () => void } | null = null;
  constructor(
    readonly name: string, readonly size: number, readonly format: Format, readonly source: Blob, readonly original: Blob,
    readonly w: number, readonly h: number, readonly thumb: string, readonly frames: number,
    readonly video: { info: VideoInfo; url: string } | null = null,
  ) {}

  /** The file made from the current edits and compression, if there is one. */
  get current() { const r = this.result; return r && r.doc === this.doc && r.output === this.output ? r : null; }
  get edited() { return !isUntouched(this.doc); }
  get changed() { return this.edited || this.output !== null; }
  /** Whether what was asked for differs from the options on screen. */
  get stale() { return !!this.output && !sameAsked(this.output, this.settings, !!this.video); }
  /** What was last saved, to know whether closing the file would lose work. */
  private kept = $state.raw<State | null>(null);
  markSaved() { this.kept = { doc: this.doc, output: this.output }; }
  get unsaved() { return (this.changed || this.fresh) && !(this.kept?.doc === this.doc && this.kept.output === this.output); }

  /** Makes the file, unless it is already made or being made. */
  make(urgent: boolean): Promise<Result | null> {
    if (this.current) return Promise.resolve(this.current);
    const { doc, output } = this;
    if (this.job?.doc === doc && this.job.output === output) return this.job.promise;
    this.working = true;
    this.error = '';
    if (this.video) return this.makeVideo(doc, output, this.video.info);
    const settings = output ? resolve(output, this, doc) : plain(this), to = outputOf(this, settings) as Output;
    return this.track(doc, output, () => cancel(this.id), encode(this.id, { from: this, to, doc, settings, plain: !output, limit: settings.neverLarger && output && to !== this.format && isUntouched(doc) ? this.size : null }, urgent).then((data) => ({ data, to })));
  }
  private makeVideo(doc: Doc, output: Settings | null, info: VideoInfo) {
    const stop = new AbortController();
    this.progress = 0;
    const made = videoEngine().then((v) => v.convertVideo(this.original, doc, info, output && resolve(output, this, doc), (p) => { this.progress = p; }, stop.signal));
    return this.track(doc, output, () => stop.abort(), made.then((r) => ({ to: r.to, data: { ...r, clean: true } })));
  }
  private track(doc: Doc, output: Settings | null, stop: () => void, work: Promise<Pick<Result, 'data' | 'to'>>): Promise<Result | null> {
    const promise: Promise<Result | null> = work.then(({ data, to }) => {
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
      if (!editor.isChosen(this)) this.made = null;
    });
    this.job = { doc, output, promise, stop };
    return promise;
  }
  upscaled(doc: Doc): Upscaled | null {
    return doc.upscale.scale > 1 && this.made && covers(this.made, doc, this.w, this.h) ? this.made : null;
  }
  /** Upscales what these edits show, unless that is done or under way. */
  upscale(doc: Doc = this.doc): Promise<Upscaled | null> {
    if (this.video || doc.upscale.scale === 1) return Promise.resolve(null);
    const have = this.upscaled(doc);
    if (have) return Promise.resolve(have);
    if (this.growing && covers(this.growing.want, doc, this.w, this.h)) return this.growing.promise;
    if (tooLarge(doc, this.w, this.h)) return Promise.reject(new Error('This is too large to upscale. Crop it first, or choose 2× in the AI upscaler.'));
    this.growing?.stop.abort(new Cancelled());
    const stop = new AbortController(), want = wanted(doc, this.w, this.h);
    this.upscaling = true;
    this.progress = 0;
    const promise = upscaleImage(this.source, want, (p) => { if (this.growing?.stop === stop) this.progress = p; }, stop.signal)
      .then((made) => { if (editor.isChosen(this) || this.job) this.made = made; return made; })
      .finally(() => { if (this.growing?.stop === stop) { this.growing = null; this.upscaling = false; } });
    this.growing = { want, promise, stop };
    return promise;
  }
  private growing: { want: Wanted; promise: Promise<Upscaled>; stop: AbortController } | null = null;
  /** Upscales now, so the preview shows it, and keeps any error for the screen. */
  prepare() {
    const { doc } = this;
    if (doc.upscale.scale === 1 || this.video) return;
    this.error = '';
    this.upscale(doc).catch((e) => { if (!(e instanceof Cancelled)) this.error = (e as Error).message; });
  }
  /** Stops work that no longer matches the edits. */
  settle() {
    if (this.growing && !covers(this.growing.want, this.doc, this.w, this.h)) this.stopUpscale();
    if (this.job && (this.job.doc !== this.doc || this.job.output !== this.output)) this.stop();
  }
  /** Frees memory when another image is shown. A file being made still finishes. */
  rest() {
    this.made = null;
    if (!this.job) this.stopUpscale();
  }
  stopUpscale() {
    this.growing?.stop.abort(new Cancelled());
    this.growing = null;
    this.upscaling = false;
  }
  stop() {
    const { job } = this;
    if (!job) return;
    this.job = null;
    this.working = false;
    job.stop();
  }
}
export interface Result { data: EncodeResult & { soundLost?: boolean }; url: string; name: string; to: Output | VideoFormat; doc: Doc; output: Settings | null }
interface State { doc: Doc; output: Settings | null }
type Snapshot = Map<string, State>;

/** The kind of file these options make of it. */
export const outputOf = (item: Item, s: Settings): Output | VideoFormat => kindOf(s, item);
/** What Save makes of a file with these edits: the chosen format, or else the one it has, as far as that can be written. */
export const savesAs = (item: Item, doc: Doc, chosen = !!item.output): Output | VideoFormat => (chosen ? outputOf(item, item.settings) : !item.video ? sameFormat(item.format) : keepsKind(doc, item.video.info.duration) ? item.video.info.kind : 'mp4');
/** For saving without compressing: the same format, close to the original. */
const plain = (item: Item): Settings => ({ ...defaultSettings, convert: false, format: 'same', quality: 92, lossless: sameFormat(item.format) === 'png' });

function savedSettings(): Settings {
  const saved = remember.read<Settings>('compress');
  return { ...defaultSettings, ...saved, video: { ...defaultVideoSettings, ...saved.video } };
}

function standIn(kind: 'photo' | 'video'): Item {
  const video = kind === 'video' ? { url: '', info: { duration: 10, fps: 30, bitrate: 8e6, codec: 'avc', sound: 'aac', hdr: null, ramp: null, kind: 'mp4' } satisfies VideoInfo } : null;
  const item = new Item(video ? 'video.mp4' : 'photo.jpg', 0, video ? 'mp4' : 'jpeg', new Blob(), new Blob(), 1600, video ? 900 : 1200, '', 1, video);
  item.blank = true;
  return item;
}

/** What a tab keeps to itself, so switching between photos and videos loses nothing. */
class Room {
  /** Holds what is set while nothing is open. */
  readonly blank: Item;
  constructor(kind: 'photo' | 'video') { this.blank = standIn(kind); }
  items = $state.raw<Item[]>([]);
  chosen = $state.raw<Item | null>(null);
  tool = $state<ToolId>('compress');
  past = $state.raw<Snapshot[]>([]);
  future = $state.raw<Snapshot[]>([]);
  /**
   * Edits being tried out in the open tool, for every image. They become part of the file on screen
   * when the tool or file is left or it is saved, and of all of them with Apply to all.
   */
  draft = $state.raw<Map<string, Doc> | null>(null);
  /** A draft that was left without applying, kept so it can still be applied. */
  left = $state.raw<{ tool: ToolId; item: Item; draft: Map<string, Doc> } | null>(null);
  steps = $state.raw<(Map<string, Doc> | null)[]>([]);
  /** Tried changes that were undone, to redo. */
  undone = $state.raw<Map<string, Doc>[]>([]);
  lastEdit = { label: '', at: 0 };
}

/** Edits photos and videos. Everything here is about the tab on screen, unless it says otherwise. */
class Editor {
  private rooms = $state.raw({ photo: new Room('photo'), video: new Room('video') });
  get settings() { return this.subject.settings; }
  pieces = $state.raw<Pieces>({ by: 'grid', columns: 3, rows: 3, width: 1000, height: 1000, across: '', down: '' });
  /** What a drag selects, in the tools that select a part of the image. */
  selecting = $state<Area['shape']>('rect');
  /** The retouching brush. Lightening and darkening keep their own strength, which should be low. */
  brush = $state.raw<{ kind: Stroke['kind']; size: number; hard: number; strength: Record<Stroke['kind'], number> }>({ kind: 'heal', size: 5, hard: 50, strength: { clone: 100, heal: 100, dodge: 30, burn: 30, erase: 100 } });
  /** Where clone and heal copy from in one image, and how far that is from where painting began. */
  copying = $state.raw<{ item: string; from: [number, number]; offset: [number, number] | null } | null>(null);
  /** The next tap chooses where to copy from. */
  choosingSource = $state(false);
  /** Whether straightening perspective shows its result, in place of the corners to drag. */
  showResult = $state(false);
  /** The shape the next covered area is drawn in. */
  hiding = $state<NonNullable<HideBox['shape']>>('rect');
  /** Takes a picture dropped on the page, while the tool that puts pictures on top is open. */
  dropped: ((file: File) => void) | null = null;
  /** What a drag on the image does in the drawing tool. */
  drawing = $state<Mark['kind'] | 'select'>('arrow');
  /** The highlighter keeps its own color and thickness, since it suits neither of the others. */
  private inks = $state.raw({ pen: { color: '#e5252a', size: 1, fill: false }, highlighter: { color: '#ffe84d', size: 5, fill: false } });
  ink(kind: Mark['kind']) { return this.inks[kind === 'highlighter' ? kind : 'pen']; }
  setInk(kind: Mark['kind'], change: Partial<Pick<Mark, 'color' | 'size' | 'fill'>>) { this.inks = { ...this.inks, [kind === 'highlighter' ? kind : 'pen']: { ...this.ink(kind), ...change } }; }
  removeMark(id: number) { this.edit(`mark-${id}-remove`, (d) => ({ ...d, marks: d.marks.filter((m) => m.id !== id) })); }
  /** The color setting waiting for a click on the image. */
  picking = $state.raw<{ id: string; source: boolean; done: (color: string) => void } | null>(null);
  /** Of the preview on screen, while a color tool is open on a photo. */
  histogram = $state.raw<Histogram | null>(null);

  get kind() { return tabs.now === 'video' ? 'video' as const : 'photo' as const; }
  private get room() { return this.rooms[this.kind]; }
  get items() { return this.room.items; }
  set items(items: Item[]) { this.room.items = items; }
  private get chosen() { return this.room.chosen; }
  private set chosen(item: Item | null) { this.room.chosen = item; }
  get past() { return this.room.past; }
  set past(past: Snapshot[]) { this.room.past = past; }
  get future() { return this.room.future; }
  set future(future: Snapshot[]) { this.room.future = future; }
  get draft() { return this.room.draft; }
  set draft(draft: Map<string, Doc> | null) { this.room.draft = draft; }
  get left() { return this.room.left; }
  set left(left: Room['left']) { this.room.left = left; }
  private get steps() { return this.room.steps; }
  private set steps(steps: Room['steps']) { this.room.steps = steps; }
  private get undone() { return this.room.undone; }
  private set undone(undone: Room['undone']) { this.room.undone = undone; }
  private get lastEdit() { return this.room.lastEdit; }
  private set lastEdit(edit: Room['lastEdit']) { this.room.lastEdit = edit; }
  get message() { return tabs.message; }
  set message(text: string) { tabs.message = text; }
  /** How many files a tab has open. */
  count(kind: 'photo' | 'video') { return this.rooms[kind].items.length; }
  /** The files a tab has open. */
  files(kind: 'photo' | 'video') { return this.rooms[kind].items; }
  /** Whether this is the file on screen, or the one that returns with its tab. */
  isChosen(item: Item) { return this.rooms[item.video ? 'video' : 'photo'].chosen === item; }

  /** The file whose options are on screen: the chosen one, or the stand-in when nothing is open. */
  get subject() { return this.chosen ?? this.room.blank; }
  get selected() { return this.chosen; }
  set selected(item: Item | null) { if (item === this.chosen) return; this.leave(); this.chosen?.rest(); this.chosen = item; item?.prepare(); }
  get tool() { return this.room.tool; }
  set tool(id: ToolId) { if (id !== this.room.tool) this.leave(); this.room.tool = id; }
  /**
   * What was being tried stays, as one step that can be undone. Only the upscaler asks first, since applying it starts
   * long work.
   */
  private leave() {
    if (this.room.tool !== 'upscale') { this.apply(); this.left = null; return; }
    this.left = this.draft && this.chosen ? { tool: this.room.tool, item: this.chosen, draft: this.draft } : null;
    this.discard();
  }

  /** Whether the open tool has changed the file on screen since it was opened. */
  get trying() { const i = this.chosen; return !!i && !!this.draft && JSON.stringify(this.view(i)) !== JSON.stringify(i.doc); }
  /** The edits the file has now. An upscale counts only once it was asked to run. */
  live(item: Item): Doc { return this.room.tool === 'upscale' ? item.doc : this.view(item); }
  /** What the image looks like now, including edits being tried out. */
  view(item: Item): Doc { return this.draft?.get(item.id) ?? item.doc; }

  /**
   * Opens photos and videos, each into its own tab, and returns those that worked. `show` brings the first of them
   * on screen. Files that turn out to have only sound go into `sounds`, and videos in an old codec into `older`.
   */
  async open(files: Iterable<File>, show = false, sounds: File[] = [], older?: File[]): Promise<Item[]> {
    this.message = '';
    const failed: string[] = [], opened: Item[] = [], { rooms } = this;
    const planned = (['photo', 'video'] as const).filter((k) => !rooms[k].items.length);
    for (const file of files) {
      try {
        const item = await read(file);
        if (item.format === 'raw' && item.w * item.h < 2e6) failed.push(`${file.name} holds only a small preview, ${item.w} × ${item.h} px.`);
        if (item.several > 1 && item.format !== 'psd') failed.push(`${file.name} holds ${item.several} ${item.format === 'tiff' ? 'pages' : 'pictures'}. Choose others in Pages and layers.`);
        const kind = item.video ? 'video' : 'photo', room = rooms[kind];
        if (rooms !== this.rooms) { discard(item); continue; } // everything was closed meanwhile
        room.items = [...room.items, item];
        if (show && !opened.length) { tabs.now = kind; this.selected = item; }
        else if (!room.chosen) { room.chosen = item; item.prepare(); }
        opened.push(item);
      } catch (e) {
        if (e instanceof Error && e.message.endsWith(onlySound)) sounds.push(file);
        else if (older && e instanceof Error && e.message.endsWith(oldCodec)) older.push(file);
        else failed.push(e instanceof Error ? e.message : String(e));
      }
    }
    this.message = failed.join(' ');
    // Looked at only now, since options can also be set while the files open.
    if (rooms === this.rooms) for (const kind of planned) if (rooms[kind].blank.changed) this.usePlan(rooms[kind]);
    return opened;
  }
  /** Gives the file on screen what was set before any was open, as one step that can be undone. Others opened with it stay as they are. */
  private usePlan(room: Room) {
    const item = room.chosen;
    if (!item) return;
    room.past = [...room.past, new Map(room.items.map((i) => [i.id, { doc: i.doc, output: i.output }]))];
    item.doc = carry(room.blank.doc, room.blank, item);
    if (room.blank.output) { const s = room.blank.settings; item.output = item.settings = s.smaller ? fitQuality(s, item, kindOf(s, room.blank)) : s; }
    room.blank.doc = defaultDoc;
    room.blank.output = null;
    item.prepare();
  }

  remove(item: Item) {
    const at = this.items.indexOf(item);
    this.items = this.items.filter((i) => i !== item);
    if (this.chosen === item) { this.selected = this.items[Math.min(at, this.items.length - 1)] ?? null; this.left = null; }
    if (this.left?.item === item) this.left = null;
    discard(item);
    this.forget(item);
    if (!this.count('photo')) releaseEncoders();
    if (!this.count('photo') && !this.count('video')) releaseFonts();
  }
  /** Takes a closed file out of undo and the edits being tried out, which hold its pictures, and drops steps that only it had. */
  private forget({ id }: Item) {
    const without = <T,>(map: Map<string, T>) => new Map([...map].filter(([key]) => key !== id));
    const same = (a: Snapshot, b: Snapshot) => a.size === b.size && [...a].every(([key, s]) => { const o = b.get(key); return o?.doc === s.doc && o.output === s.output; });
    const trim = (steps: Snapshot[]) => {
      const kept: Snapshot[] = [];
      let after = this.snapshot();
      for (const s of steps.map(without).reverse()) if (!same(s, after)) { kept.push(s); after = s; }
      return kept.reverse();
    };
    this.past = trim(this.past);
    this.future = trim(this.future);
    if (this.draft) this.draft = this.items.length ? without(this.draft) : null;
    this.undone = this.items.length ? this.undone.map(without) : [];
    this.steps = this.items.length ? this.steps.map((s) => s && without(s)) : [];
    if (this.left) this.left = { ...this.left, draft: without(this.left.draft) };
  }
  /** Closes every photo and video. */
  closeAll() {
    for (const kind of ['photo', 'video'] as const) {
      const room = this.rooms[kind], items = room.items;
      for (const i of items) discard(i);
      this.rooms = { ...this.rooms, [kind]: new Room(kind) };
    }
    releaseEncoders();
    releaseFonts();
  }

  /** Tries out a change. Quick repeats of one label undo as one step. */
  edit(label: string, change: (doc: Doc, item: Item) => Doc) {
    if (!this.chosen) { const { blank } = this.room; blank.doc = change(blank.doc, blank); return; }
    const now = Date.now();
    if (!this.draft || label !== this.lastEdit.label || now - this.lastEdit.at > 800) this.steps = [...this.steps.slice(-99), this.draft];
    this.lastEdit = { label, at: now };
    this.left = null;
    this.undone = [];
    this.draft = new Map(this.items.map((i) => [i.id, change(this.view(i), i)]));
  }
  discard() {
    this.draft = null;
    this.steps = [];
    this.undone = [];
    this.lastEdit = { label: '', at: 0 };
  }
  apply(all = false) {
    const { draft } = this;
    if (!draft || !this.chosen) return;
    const only = this.chosen, { trying } = this;
    this.discard();
    if (!trying && !all) return; // changed and changed back
    this.change(() => { for (const i of all ? this.items : [only]) { const next = draft.get(i.id); if (next) i.doc = i === only || i.video ? next : movePlaces(i.doc, next, only, i); } });
  }
  /** Applies the draft that was left behind. */
  applyLeft() {
    const { left } = this;
    this.left = null;
    if (left) this.change(() => { left.item.doc = left.draft.get(left.item.id) ?? left.item.doc; });
  }
  /** Changes applied edits or compression, as one step that can be undone. */
  change(run: () => void) {
    if (!this.chosen) return run(); // the stand-in, which has no undo
    this.past = [...this.past.slice(-99), this.snapshot()];
    this.future = [];
    run();
    for (const i of this.items) i.settle();
    this.chosen?.prepare();
  }

  private snapshot(): Snapshot { return new Map(this.items.map((i) => [i.id, { doc: i.doc, output: i.output }])); }
  private step(from: 'past' | 'future', to: 'past' | 'future') {
    const snap = this[from].at(-1);
    if (!snap) return;
    this[to] = [...this[to], this.snapshot()];
    this[from] = this[from].slice(0, -1);
    for (const item of this.items) {
      const s = snap.get(item.id);
      if (s) { item.doc = s.doc; item.output = s.output; if (s.output) item.settings = s.output; }
      item.settle();
    }
    this.chosen?.prepare();
  }
  /** Takes back the last try-out change first, then applied ones. */
  undo() {
    if (!this.draft) return this.step('past', 'future');
    this.undone = [...this.undone, this.draft];
    this.draft = this.steps.at(-1) ?? null;
    this.steps = this.steps.slice(0, -1);
    this.lastEdit = { label: '', at: 0 };
  }
  redo() {
    const next = this.undone.at(-1);
    if (!next) { if (!this.draft) this.step('future', 'past'); return; }
    this.steps = [...this.steps, this.draft];
    this.draft = next;
    this.undone = this.undone.slice(0, -1);
  }
  get canRedo() { return this.undone.length > 0 || (!this.draft && this.future.length > 0); }
  /** What the open files are called together. */
  get words() { return this.kind === 'video' ? 'videos' : 'images'; }
  /** Files with work in them that was not saved. */
  get unsaved() { return Object.values(this.rooms).some((r) => (r === this.room ? this.trying : !!r.draft) || r.items.some((i) => i.unsaved)); }
  get canUndo() { return !!this.draft || this.past.length > 0; }

  /** Recipes and the file name pattern stay in this browser, while remembering is on. */
  recipes = $state.raw<Recipe[]>(readRecipes(remember.read<{ list: unknown }>('recipes').list));
  pattern = $state(typeof remember.read<{ pattern: string }>('names').pattern === 'string' ? remember.read<{ pattern: string }>('names').pattern! : usualPattern);
  setRecipes(list: Recipe[]) {
    this.recipes = list;
    remember.write('recipes', { list });
  }
  setPattern(pattern: string) {
    this.pattern = pattern;
    remember.write('names', { pattern });
  }
  /** Puts a recipe's edits and format on this image or all of them, as one step that can be undone. Nothing is made until saved. */
  useRecipe(recipe: Recipe, all: boolean) {
    const items = all ? this.items : this.chosen ? [this.chosen] : [];
    const settings: Settings = { ...this.settings, ...recipe.settings };
    this.discard();
    this.set(recipe.settings);
    const chosen = converts(settings) || shrinks(settings);
    this.change(() => { for (const i of items) { i.doc = applyRecipe(i.doc, recipe, i.w, i.h); i.settings = settings; i.output = chosen ? settings : null; } });
  }

  /**
   * The name a file is saved under: the one typed for it, or else the pattern, with the ending of what is made.
   * Without `to`, the file is saved as it was opened.
   */
  nameFor(item: Item, to: Output | VideoFormat | null, size = layout(item.doc, item.w, item.h).out): string {
    const usual = to ? outputName(item.name, to) : item.name;
    if (!item.saveAs && this.pattern === usualPattern) return usual;
    const ending = usual.slice(usual.lastIndexOf('.') + 1), dot = item.name.lastIndexOf('.');
    const items = this.rooms[item.video ? 'video' : 'photo'].items, width = 'w' in size ? size.w : 0, height = 'h' in size ? size.h : 0;
    const chosen = item.saveAs || fillName(this.pattern, { name: dot > 0 ? item.name.slice(0, dot) : item.name, number: items.indexOf(item) + 1, of: items.length, date: today(), width, height });
    return fileName(chosen, to ? item.name : '', ending);
  }

  /** Whether saving gives the file another name, which is reason enough to save it. */
  renames(item: Item) { return !!item.saveAs || this.pattern !== usualPattern; }

  set(change: Partial<Settings>) {
    this.subject.settings = lastUsed = { ...this.settings, ...change };
    remember.write('compress', lastUsed);
  }
  /** Every file back to the usual format and quality. */
  resetSettings() {
    this.set(defaultSettings);
    for (const { items, blank } of Object.values(this.rooms)) for (const i of [...items, blank]) i.settings = defaultSettings;
  }
  /**
   * Turns Compress or Convert on or off for this file, with the options that go with it, as one step that can be undone.
   * Nothing is made yet. A new kind of file starts at a good quality for it.
   */
  choose(change: Partial<Settings>) {
    const item = this.subject, was = item.asks, next = { ...was, ...change };
    const fitted = next.smaller ? fitQuality(next, item, was.smaller ? kindOf(was, item) : 'other' as Output) : next;
    this.change(() => { item.settings = fitted; item.output = fitted.convert || fitted.smaller ? fitted : null; });
    lastUsed = fitted;
    remember.write('compress', lastUsed);
  }
  /** Makes the file on screen as chosen, to see it before saving. */
  make() {
    const item = this.chosen;
    if (!item?.output) return;
    this.change(() => { item.output = item.settings; item.setTrial(null); });
    void item.make(true);
  }
  /** Uses what one tool is set to on every open file, and makes them. What the other tool did to each stays. */
  makeAll(tool: 'compress' | 'convert') {
    const from = this.chosen;
    if (!from) return;
    const { asks } = from, to = kindOf(asks, from);
    this.change(() => {
      for (const i of this.items) {
        const was = i.asks, next = i === from ? asks : share(asks, was, tool, i);
        i.settings = i.output = next.smaller && i !== from ? fitQuality(next, i, tool === 'compress' ? to : kindOf(was, i)) : next;
        i.setTrial(null);
      }
    });
    for (const i of this.items) void i.make(i === from);
  }
  setVideo(change: Partial<Settings['video']>) { this.set({ video: { ...this.settings.video, ...change } }); }

  /** Saving takes along what is being tried, and the options as they are on screen now. */
  private take(items: Item[]) {
    this.apply();
    const stale = items.filter((i) => i.stale);
    if (stale.length) this.change(() => { for (const i of stale) i.output = i.settings; });
  }
  async save() {
    this.take(this.chosen ? [this.chosen] : []);
    const item = this.chosen;
    if (!item) return;
    if (!item.changed && (item.fresh || this.renames(item))) {
      const url = URL.createObjectURL(item.original);
      download(url, this.nameFor(item, null));
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      item.markSaved();
      return;
    }
    const r = await item.make(true);
    if (!r) return;
    download(r.url, this.nameFor(item, r.to, { w: r.data.width, h: r.data.height }));
    if (r === item.current) item.markSaved();
  }
  /** The picture as it would be saved, as a PNG, which every app can paste. */
  private async picture(item: Item): Promise<Blob> {
    const made = item.changed ? await item.make(true) : null, blob = item.changed ? made?.data.blob : item.source;
    if (!blob) throw new Error(item.error || 'The picture could not be made.');
    // Most browsers can't read TIFF or JPEG XL back, so the picture is made again as a PNG.
    if (made && (made.to === 'tiff' || made.to === 'jxl')) {
      return (await encode(`copy-${item.id}`, { limit: null, from: item, to: 'png', doc: item.doc, settings: { ...plain(item), lossless: true, still: true } }, true)).blob;
    }
    if (blob.type === 'image/png') return blob;
    return pictureFile(drawn(await createImageBitmap(blob)), 'The picture is too large to copy.');
  }
  /** Puts the picture on the clipboard. Says in `message` what went wrong. */
  async copy(): Promise<boolean> {
    this.take(this.chosen ? [this.chosen] : []);
    const item = this.chosen;
    if (!item || item.video) return false;
    // Safari only allows this while a click is handled, so it gets a promise of the picture.
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': this.picture(item) })]); return true; } catch (e) { this.message = `The picture could not be copied. ${(e as Error).name === 'NotAllowedError' ? 'The browser did not allow it.' : (e as Error).message}`; return false; }
  }
  /** Hands the result to another app, on devices that can. */
  async share() {
    this.take(this.chosen ? [this.chosen] : []);
    const item = this.chosen;
    if (!item) return;
    try {
      const r = item.changed ? await item.make(true) : null, blob = r?.data.blob ?? item.original;
      await navigator.share({ files: [new File([blob], this.nameFor(item, r?.to ?? null, r ? { w: r.data.width, h: r.data.height } : undefined), { type: blob.type })] });
    } catch (e) { if ((e as Error).name !== 'AbortError') this.message = 'This file could not be shared. Save it instead.'; }
  }
  /** Images that were not changed go into the zip as they are. */
  async saveAll() {
    this.take(this.items);
    if (this.items.reduce((n, i) => n + (i.current?.data.blob.size ?? i.size), 0) > 1.5e9) { this.message = 'These files are too large for one zip. Save them one at a time.'; return; }
    const made = (await Promise.all(this.items.map(async (i) => {
      if (!i.changed) return { name: this.nameFor(i, null), blob: i.original };
      const r = await i.make(false);
      return r && { name: this.nameFor(i, r.to, { w: r.data.width, h: r.data.height }), blob: r.data.blob };
    }))).filter((m) => m !== null);
    const names = uniqueNames(made.map((m) => m.name)), lost = this.items.length - made.length;
    if (lost) this.message = `${lost} of the ${this.words} could not be made, so the zip leaves them out.`;
    this.saveZip(await Promise.all(made.map(async (m, n) => ({ name: names[n], data: new Uint8Array(await m.blob.arrayBuffer()) }))), `${this.words}.zip`);
    for (const i of this.items) if (!i.changed || i.current) i.markSaved();
  }
  /** Stops the upscaler and takes it off this image. */
  stopUpscale(item: Item) { this.change(() => { item.doc = { ...item.doc, upscale: noUpscale }; }); }
  /** Stops making files. The chosen format and quality stay, and so do finished files. */
  stop(...items: Item[]) {
    for (const i of items) i.stop();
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

/** Stops all work on a file and lets go of everything made for it. */
function discard(item: Item) {
  item.stop();
  item.stopUpscale();
  for (const url of [item.thumb, item.video?.url, item.result?.url]) if (url) URL.revokeObjectURL(url);
  item.result = item.made = null;
  item.setTrial(null);
  if (codes.read?.id === item.id) codes.read = null;
}

export const usualPattern = '{name}';
/** Today where the person is, as 2026-12-27. */
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

async function read(file: File): Promise<Item> {
  const format = detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (isVideo(format)) return readVideo(file, format);
  if (format === 'raw' || (format === 'tiff' && /\.(nef|arw|dng)$/i.test(file.name))) return readRaw(file);
  if (format === 'psd') return readPsdFile(file);
  let source: Blob = file;
  if (format === 'svg') source = await drawSvg(file);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(source); } catch {
    if (format === 'heic' || format === 'tiff' || format === 'jxl') {
      let count: number;
      try { ({ source, count } = await convertRare(file, format)); } catch (e) { throw new Error(`${file.name}: ${(e as Error).message}`); }
      const item = await finish(file, format, source, await createImageBitmap(source));
      item.several = count;
      return item;
    }
    throw new Error(format === 'other' ? `${file.name} is not an image or video this editor can open.`
      : `${file.name} is damaged or too large to open.`);
  }
  return finish(file, format, source, bitmap);
}

/** A PSD opens flattened. Its layers are chosen in Pages and layers. */
async function readPsdFile(file: File): Promise<Item> {
  try {
    const { openSeveral } = await import('../engine/several'), psd = await openSeveral('psd', file);
    try {
      const source = await psd.png(-1), item = await finish(file, 'psd', source, await createImageBitmap(source));
      item.several = psd.parts.length;
      return item;
    } finally { psd.close(); }
  } catch (e) { throw new Error(`${file.name}: ${(e as Error).message}`); }
}

/** A RAW file opens as the picture the camera stored in it. */
async function readRaw(file: File): Promise<Item> {
  const found = await findPreview(file);
  if (!found) throw new Error(`${file.name}: this RAW file holds no picture that can be shown here.`);
  const source = await withOrientation(found.jpeg, found.orientation);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(source); } catch { throw new Error(`${file.name}: the picture inside this RAW file is damaged.`); }
  return finish(file, 'raw', source, bitmap);
}

async function readVideo(file: File, format: VideoFormat): Promise<Item> {
  try {
    const { openVideo, videoType } = await videoEngine(), { w, h, info, poster } = await openVideo(file, format);
    // Safari plays a file only when its type is set, and the system doesn't always know it.
    const url = URL.createObjectURL(file.slice(0, file.size, videoType(format)));
    return new Item(file.name || `pasted.${format}`, file.size, format, poster, file, w, h, await smallPicture(await createImageBitmap(poster)), 1, { info, url });
  } catch (e) { throw new Error(`${file.name} could not be opened. ${(e as Error).message}`); }
}

/** Closes the bitmap. */
async function smallPicture(bitmap: ImageBitmap): Promise<string> {
  const k = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height)), c = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return pictureFile(c).then((small) => URL.createObjectURL(small), () => '');
}
async function finish(file: File, format: Format, source: Blob, bitmap: ImageBitmap): Promise<Item> {
  const { width, height } = bitmap;
  return new Item(file.name || 'pasted.png', file.size, format, source, file, width, height, await smallPicture(bitmap), await countFrames(source, format));
}

/** Turns a file most browsers can't show into a PNG they can. */
async function convertRare(file: File, format: 'heic' | 'tiff' | 'jxl'): Promise<{ source: Blob; count: number }> {
  const { data, width, height, wide, count = 1 } = await readRare(format, await file.arrayBuffer()), c = new OffscreenCanvas(width, height);
  c.getContext('2d')!.putImageData(new ImageData(data, width, height, { colorSpace: wide ? 'display-p3' : 'srgb' }), 0, 0);
  return { source: await pictureFile(c, 'The image is too large to open.'), count };
}

/** Workers can't draw SVG, so it becomes pixels here, at least 1024 on its longest side. */
async function drawSvg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' })), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024, k = Math.max(1, 1024 / Math.max(w, h));
    const c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await pictureFile(c);
  } catch { throw new Error(`${file.name} could not be drawn.`); } finally { URL.revokeObjectURL(url); }
}

export const editor = new Editor();
