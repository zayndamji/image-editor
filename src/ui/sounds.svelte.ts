import type { SoundInfo } from '../engine/sound';
import type { LongInfo } from '../engine/sound-long';
import type { Measured } from '../engine/sound-worker';
import { zip } from 'fflate';
import { outputName, uniqueNames, type AudioFormat } from '../lib/files';
import { applyOps, defaultSoundSettings, nearRate, resolveSound, smallerRate, type Channels, type SoundOp, type SoundSettings } from '../lib/sound';
import { recorder } from './recorder.svelte';
import { remember } from './remember.svelte';
import { download } from './store.svelte';

export type SoundTool = 'shrink' | 'convert' | 'details' | 'cut' | 'volume' | 'loudness' | 'fade' | 'speed' | 'pitch' | 'eq' | 'compress' | 'echo' | 'silence' | 'noise' | 'reverse' | 'join' | 'split' | 'mix' | 'record' | 'ringtone';
/** The sound engine is large, so it loads with the first sound. */
const engine = () => import('../engine/sound').catch(() => { throw new Error('The sound tools could not be loaded. Connect to the internet once, then reload.'); });
export const longEngine = () => import('../engine/sound-long');
/** What was done to a sound: its edits, and the file asked for with Convert. */
interface State { ops: SoundOp[]; output: SoundSettings | null; tags?: Partial<Tags> }
/** The details a music player shows, which can be changed. */
export type Tags = Pick<SoundInfo['tags'], 'title' | 'artist' | 'album' | 'images'>;
interface Result { state: State; blob: Blob; name: string }
/** A copied part: what the worker calls it, its length, and the sound it came from. */
export interface Clipboard { clip: string; seconds: number; from: string }

function savedSettings(): SoundSettings {
  return { ...defaultSoundSettings, ...remember.read<SoundSettings>('sound') };
}
/** What was last chosen, which a new sound starts with. */
let lastUsed = savedSettings();

export class Sound {
  readonly id: string;
  /** Stands in until a sound is open, so that every tool can be seen and set. It has no samples. */
  blank = false;
  /** The format, data rate and the rest of this sound's own file. */
  settings = $state.raw<SoundSettings>(lastUsed);
  /** As it was when it was last saved. */
  private saved = $state.raw<State | null>(null);
  state = $state.raw<State>({ ops: [], output: null });
  private past = $state.raw<State[]>([]);
  private future = $state.raw<State[]>([]);
  /** An edit being tried out. It is heard and drawn, and becomes real when the tool or the sound is left, or on saving. */
  draft = $state.raw<SoundOp | null>(null);
  /** The sound as it is heard now. */
  view = $state.raw<{ buffer: AudioBuffer; blocks: Float32Array; measured: Measured | null } | null>(null);
  selection = $state.raw<{ from: number; to: number } | null>(null);
  time = $state(0);
  /** Taken from a video, or made here, so it can be saved without further edits. */
  fresh = $state(false);
  /** Made here out of other sounds or recorded, so there is no original file to compare sizes with. */
  built = $state(false);
  working = $state(false);
  progress = $state(0);
  error = $state('');
  result = $state.raw<Result | null>(null);
  private drawing: Promise<void> = Promise.resolve();
  private wanted = 0;
  private job: AbortController | null = null;
  /** The draft the sound was last worked out with, and its length without one. */
  drawn = $state.raw<SoundOp | null>(null);
  private undrafted = $state(0);
  constructor(id: string, readonly name: string, readonly size: number, readonly format: AudioFormat, readonly info: SoundInfo) {
    this.id = id;
    if (info.bitrate) this.settings = { ...lastUsed, kbps: nearRate(lastUsed.kbps, info.bitrate) };
  }

  /** Kept apart from the sound itself, which is let go while another is on screen. */
  private length = $state<number | null>(null);
  get seconds() { return this.length ?? this.info.seconds; }
  get edited() { return this.state.ops.length > 0 || !!this.state.tags; }
  /** The tags that will be saved: the file's own, with any changes. */
  get tags(): SoundInfo['tags'] { return { ...this.info.tags, ...this.state.tags }; }
  setTags(change: Partial<Tags>) { this.change({ ...this.state, tags: { ...this.state.tags, ...change } }); }
  /** Changed tags are written even when the box to keep them is off. */
  private settingsFor(s: SoundSettings): SoundSettings { return this.state.tags ? { ...s, tags: true } : s; }
  get changed() { return this.fresh || this.edited || !!this.state.output; }
  /** Closing it now would lose something. */
  get unsaved() { return !!this.draft || (this.changed && this.state !== this.saved); }
  /** How much shorter the draft makes it. */
  get shorter() { return this.undrafted - this.seconds; }
  /** Pauses were looked for, and none were found. */
  get nothingToCut() { return this.draft?.type === 'shorten' && this.drawn === this.draft && this.shorter < 0.01; }
  get current() { return this.result?.state === this.state ? this.result : null; }
  get canUndo() { return !!this.draft || this.past.length > 0; }
  get canRedo() { return !!this.undone || (!this.draft && this.future.length > 0); }

  /** Works out the sound again after a change. */
  draw(wait = 0): Promise<void> {
    if (this.blank) return Promise.resolve();
    const mine = ++this.wanted;
    // A later call takes over. Without one, the sound has been put away, and there is nothing to wait for.
    const later = () => (this.drawing === own ? undefined : this.drawing);
    const own: Promise<void> = (async () => {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (mine !== this.wanted) return later();
      const draft = this.draft, ops = draft ? [...this.state.ops, draft] : this.state.ops;
      try {
        const view = await (await engine()).renderSound(this.id, this.info.rate, ops, sounds.tool === 'loudness' && sounds.chosen === this);
        if (mine !== this.wanted) return later();
        const at = soundPlayer.playing && sounds.chosen === this;
        this.drawn = draft;
        if (!draft) this.undrafted = view.buffer.duration;
        this.view = view;
        this.length = view.buffer.duration;
        this.error = '';
        this.time = Math.min(this.time, view.buffer.duration);
        if (this.selection && this.selection.to > view.buffer.duration) this.selection = null;
        if (at) soundPlayer.play(this);
      } catch (e) { if (mine === this.wanted) this.error = (e as Error).message; }
    })();
    return (this.drawing = own);
  }
  private set(state: State) {
    this.job?.abort();
    this.state = state;
  }
  private change(state: State) {
    this.past = [...this.past.slice(-99), this.state];
    this.future = [];
    this.undone = null;
    this.set(state);
  }
  /** A change that was undone while its tool is still open, to redo. */
  private undone = $state.raw<SoundOp | null>(null);
  try(op: SoundOp | null) {
    this.draft = op;
    this.undone = null;
    if (this.blank) return;
    if (!op) void this.draw();
    // A long sound takes too long to work out at each step of a slider, so it waits until the slider rests.
    else if (this.seconds > 60) void this.draw(120);
    else if (!this.following) void this.follow();
  }
  /** Works out one change at a time, then the newest, so that it is heard while a slider is still moving. */
  private following = false;
  private async follow() {
    this.following = true;
    let done: SoundOp | null;
    do { done = this.draft; await this.draw(); } while (this.draft && this.draft !== done);
    this.following = false;
  }
  /** Makes an edit real: the one given, or the one being tried out. */
  apply(op = this.draft) {
    if (!op || this.blank) return;
    // What is being tried comes first, since times given now are times in what is heard.
    if (this.draft && op !== this.draft) this.apply();
    if (op === this.draft && this.nothingToCut) return this.try(null);
    this.draft = null;
    this.change({ ...this.state, ops: [...this.state.ops, op] });
    if (op.type === 'keep' || op.type === 'remove') { this.selection = null; this.time = op.type === 'remove' ? op.from : 0; }
    // After these, the selected times would mean another part.
    if (['speed', 'shorten', 'paste', 'insert', 'repeat'].includes(op.type)) this.selection = null;
    // A sound that isn't on screen is worked out only when it is shown or saved.
    if (sounds.chosen === this) void this.draw();
    else { this.wanted++; this.view = null; }
  }
  undo() {
    const { draft } = this;
    if (draft) { this.try(null); this.undone = draft; return; }
    const last = this.past.at(-1);
    if (!last) return;
    this.future = [...this.future, this.state];
    this.past = this.past.slice(0, -1);
    this.set(last);
    if (last.output) this.settings = last.output;
    this.selection = null;
    void this.draw();
  }
  redo() {
    if (this.undone) return this.try(this.undone);
    const next = this.future.at(-1);
    if (this.draft || !next) return;
    this.past = [...this.past, this.state];
    this.future = this.future.slice(0, -1);
    this.set(next);
    if (next.output) this.settings = next.output;
    this.selection = null;
    void this.draw();
  }
  /** Asks for a kind of file, without making it yet. */
  want(output: SoundSettings | null) { this.change({ ...this.state, output }); }
  /** The options as far as they were chosen for this sound. */
  get asks(): SoundSettings { return this.state.output ? this.settings : { ...this.settings, convert: false, smaller: false }; }
  /** Turns Compress or Convert on or off, with the options that go with it. Nothing is made yet. */
  choose(change: Partial<SoundSettings>) {
    const was = this.asks, next = { ...was, ...change }, kind = (s: SoundSettings) => resolveSound(s, this.plain).format;
    if (next.smaller && (!was.smaller || kind(next) !== kind(was)) && !change.kbps) next.kbps = smallerRate(kind(next), this.info.bitrate);
    this.settings = next;
    this.want(next.convert || next.smaller ? next : null);
  }
  /** The options for the encoder. */
  get full(): SoundSettings { const { output } = this.state; return output ? resolveSound(output, this.plain) : this.plain; }
  /** The kind of file it stays without Convert, and the one Save makes. */
  get kind() { return this.plain.format; }
  get saves() { return resolveSound(this.asks, this.plain).format; }
  convert(output: SoundSettings | null) {
    this.want(output);
    if (output) void this.make();
  }
  /** Without Convert, a sound keeps its kind of file, in high quality. */
  private get plain(): SoundSettings {
    const f = this.format, format = f === 'flac' ? 'flac' : f === 'mp3' ? 'mp3' : f === 'm4a' || f === 'aac' ? 'm4a' : f === 'ogg' ? 'opus' : 'wav';
    return { format, kbps: Math.min(320, Math.max(192, Math.round(this.info.bitrate / 1000))), mono: false, tags: true };
  }
  async make(): Promise<Result | null> {
    if (this.current) return this.current;
    this.job?.abort();
    const job = this.job = new AbortController(), { state } = this, s = this.full;
    this.working = true;
    this.progress = 0;
    this.error = '';
    try {
      await (this.view ? this.drawing : this.draw());
      if (job.signal.aborted || !this.view) return null;
      const kind = s.format === 'opus' ? 'ogg' : s.format, blob = await (await engine()).writeSound(this.view.buffer, this.settingsFor(s), this.tags, (p) => { if (this.job === job) this.progress = p; }, job.signal);
      if (this.job !== job || job.signal.aborted) return null;
      return (this.result = { state, blob, name: this.fresh ? `${this.name.replace(/\.[^.]+$/, '')}.${kind}` : outputName(this.name, kind) });
    } catch (e) {
      if (this.job === job && !job.signal.aborted) this.error = (e as Error).message;
      return null;
    } finally { if (this.job === job) { this.working = false; this.job = null; } }
  }
  /** Saves each span of the edited sound as its own file, together in one zip. */
  async split(spans: { from: number; to: number }[]) {
    this.apply();
    this.take();
    this.job?.abort();
    const { state } = this;
    const job = this.job = new AbortController(), s = this.full, kind = s.format === 'opus' ? 'ogg' : s.format;
    const base = this.name.replace(/\.[^.]+$/, ''), digits = String(spans.length).length;
    this.working = true;
    this.progress = 0;
    this.error = '';
    try {
      await (this.view ? this.drawing : this.draw());
      const whole = this.view?.buffer;
      if (!whole || job.signal.aborted) return;
      const files: { name: string; data: Uint8Array }[] = [], { writeSound } = await engine();
      for (const [n, span] of spans.entries()) {
        const from = Math.round(span.from * whole.sampleRate), to = Math.min(whole.length, Math.round(span.to * whole.sampleRate));
        const part = new AudioBuffer({ length: Math.max(1, to - from), numberOfChannels: whole.numberOfChannels, sampleRate: whole.sampleRate });
        for (let c = 0; c < whole.numberOfChannels; c++) part.copyToChannel(whole.getChannelData(c).subarray(from, to), c);
        const blob = await writeSound(part, this.settingsFor(s), this.tags, (p) => { if (this.job === job) this.progress = (n + p) / spans.length; }, job.signal);
        files.push({ name: `${base}-${String(n + 1).padStart(digits, '0')}.${kind}`, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const all = await zipped(files);
      if (this.job === job && !job.signal.aborted) { give(all, `${base}-parts.zip`); this.kept(state); }
    } catch (e) {
      if (this.job === job && !job.signal.aborted) this.error = (e as Error).message;
    } finally { if (this.job === job) { this.working = false; this.job = null; } }
  }
  /** The copied parts that this sound's edits, past and undone ones too, take samples from. */
  get clips() {
    return [this.state, ...this.past, ...this.future].flatMap((s) => s.ops.flatMap((op) => (op.type === 'paste' ? [op.clip] : [])));
  }
  /** Saves a stretch of the sound, up to 30 seconds, as a ringtone file for phones. */
  async ringtone(from: number, to: number, fade: boolean) {
    this.job?.abort();
    const job = this.job = new AbortController();
    this.working = true;
    this.progress = 0;
    this.error = '';
    try {
      await (this.view ? this.drawing : this.draw());
      const whole = this.view?.buffer;
      if (!whole || job.signal.aborted) return;
      const all = Array.from({ length: whole.numberOfChannels }, (_, i) => whole.getChannelData(i)) as Channels;
      const channels = applyOps(all, whole.sampleRate, [{ type: 'keep', from, to }, { type: 'fade', in: 0, out: fade ? 1.5 : 0 }]);
      const part = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: whole.sampleRate });
      channels.forEach((c, i) => part.copyToChannel(c, i));
      const blob = await (await engine()).writeSound(part, { format: 'm4a', kbps: 192, mono: false, tags: true }, this.tags, (p) => { if (this.job === job) this.progress = p; }, job.signal);
      if (this.job === job && !job.signal.aborted) give(blob, `${this.name.replace(/\.[^.]+$/, '')}.m4r`);
    } catch (e) {
      if (this.job === job && !job.signal.aborted) this.error = (e as Error).message;
    } finally { if (this.job === job) { this.working = false; this.job = null; } }
  }
  /** Stops making a file. The chosen format stays. */
  stop() {
    this.job?.abort();
    this.job = null;
    this.working = false;
  }
  /** The options may have changed since the format was chosen. What is on screen counts. */
  take() { const { output } = this.state; if (output && JSON.stringify(output) !== JSON.stringify(this.settings)) this.want(this.settings); }
  async save() {
    this.apply();
    this.take();
    if (!this.changed) return;
    const r = await this.make();
    if (r) { give(r.blob, r.name); this.kept(r.state); }
  }
  /** Notes what has been saved, so that closing doesn't ask. */
  kept(state: State) { this.saved = state; }
  /** Lets go of the edited sound while another is shown. It is worked out again when needed. */
  rest() { if (!this.working) { this.wanted++; this.view = null; } }
  close() {
    this.job?.abort();
    this.wanted++;
    this.view = this.result = null;
    void engine().then((e) => e.dropSound(this.id));
  }
}

/** Hands a file to the browser to save. */
export function give(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** Packs files without compressing them again, since sounds are compressed already. */
export const zipped = (files: { name: string; data: Uint8Array }[]) => new Promise<Blob>((ok, no) => {
  const names = uniqueNames(files.map((f) => f.name));
  zip(Object.fromEntries(files.map((f, i) => [names[i], [f.data, { level: 0 }] as const])), (error, data) => {
    if (error) no(new Error('The zip file could not be made.')); else ok(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
  });
});

/** Plays the sound on screen. */
class SoundPlayer {
  playing = $state(false);
  private context: AudioContext | null = null;
  private node: AudioBufferSourceNode | null = null;
  play(sound: Sound) {
    const { view } = sound;
    if (!view) return;
    this.pause();
    const context = this.context ??= new AudioContext(), node = context.createBufferSource(), part = sound.selection, end = part?.to ?? view.buffer.duration;
    void context.resume();
    if (sound.time >= end - 0.02 || (part && sound.time < part.from)) sound.time = part?.from ?? 0;
    const from = sound.time, began = context.currentTime;
    node.buffer = view.buffer;
    node.connect(context.destination);
    node.start(0, from, end - from);
    this.node = node;
    this.playing = true;
    const tick = () => {
      if (this.node !== node) return;
      sound.time = Math.min(end, from + context.currentTime - began);
      if (sound.time >= end) { this.pause(); sound.time = part?.from ?? 0; } else requestAnimationFrame(tick);
    };
    tick();
  }
  pause() {
    this.playing = false;
    const { node } = this;
    this.node = null;
    node?.stop();
    node?.disconnect();
  }
  /** Gives the sound output back to the system. */
  release() { this.pause(); void this.context?.close(); this.context = null; }
  toggle(sound: Sound) { if (this.playing) this.pause(); else this.play(sound); }
  /** Moves to a time, and carries on from there if it was playing. */
  seek(sound: Sound, time: number) {
    const { playing } = this;
    this.pause();
    sound.time = Math.min(sound.seconds, Math.max(0, time));
    if (playing) this.play(sound);
  }
}
export const soundPlayer = new SoundPlayer();

function standIn() {
  const sound = new Sound('', '', 0, 'wav', { size: 0, seconds: 0, rate: 48_000, channels: 2, codec: '', bitrate: 0, tags: {} });
  sound.blank = true;
  return sound;
}
/** A sound too long to edit. */
export class LongSound {
  settings = $state.raw<SoundSettings>(lastUsed);
  constructor(readonly file: File, readonly info: LongInfo) {}
}
class Sounds {
  items = $state.raw<Sound[]>([]);
  private shown = $state.raw<Sound | null>(null);
  private open_ = $state<SoundTool>('cut');
  /** Holds what is set while nothing is open. */
  blank = $state.raw(standIn());
  /** The change being tried in each of the stand-in's tools, and whether a data rate was picked there. */
  private tried: Partial<Record<SoundTool, SoundOp | null>> = {};
  private picked = false;
  /** What is set in tools that make something new from a sound. */
  insert = $state(1);
  times = $state(2);
  loud = $state.raw({ target: -16, peak: -1 });
  crossfade = $state(0);
  parts = $state<{ by: 'time' | 'parts' | 'pauses'; each: number | null; count: number; threshold: number; pause: number }>({ by: 'parts', each: null, count: 2, threshold: -40, pause: 1 });
  ringFade = $state(true);

  get chosen() { return this.shown; }
  /** The sound on screen, or what stands in for one. */
  get subject() { return this.shown ?? this.blank; }
  set chosen(sound: Sound | null) {
    const left = this.shown;
    if (sound === left) return;
    soundPlayer.pause();
    this.shown = sound;
    // Applied once it is off screen, so that it isn't worked out for nothing.
    left?.apply();
    left?.rest();
    if (sound && !sound.view) void sound.draw();
  }
  get tool() { return this.open_; }
  set tool(tool: SoundTool) {
    if (tool === this.open_) return;
    // A recording that is still going is kept, so that nothing keeps listening out of sight.
    if (this.open_ === 'record') recorder.stop();
    if (this.shown) this.shown.apply();
    else { this.tried[this.open_] = this.blank.draft; this.blank.draft = this.tried[tool] ?? null; }
    this.open_ = tool;
    if (tool === 'loudness' && this.shown?.view && !this.shown.view.measured) void this.shown.draw();
  }
  /** Output settings for the sound on screen, remembered for the next one. */
  setOutput(change: Partial<SoundSettings>) {
    const to = this.long[0] ?? this.subject;
    lastUsed = { ...lastUsed, ...change };
    remember.write('sound', lastUsed);
    to.settings = { ...to.settings, ...change };
    this.blank.settings = lastUsed;
    if (change.kbps && !this.long.length && !this.shown) this.picked = true;
  }
  /** A format, with its usual data rate, or less for a sound that has less to keep. */
  setFormat({ format, kbps }: { format: SoundSettings['format']; kbps: number }) {
    const to = this.long[0] ?? this.subject, { bitrate } = to.info;
    this.setOutput({ format, ...(kbps && { kbps }) });
    if (kbps && bitrate) to.settings = { ...to.settings, kbps: nearRate(kbps, bitrate) };
    this.picked = false;
  }
  /** Every sound back to the usual format and data rate. */
  resetSettings() {
    this.setOutput(defaultSoundSettings);
    for (const s of [...this.items, ...this.long]) s.settings = defaultSoundSettings;
    this.picked = false;
  }
  /** Sounds too long to edit, waiting to be converted. The first one is on screen. */
  long = $state.raw<LongSound[]>([]);
  /** Opens one file. Returns what went wrong, or nothing. */
  async open(file: File, format: AudioFormat, show: boolean, built = false): Promise<string> {
    try {
      const id = crypto.randomUUID(), info = await (await engine()).openSound(id, file), sound = new Sound(id, file.name || `pasted.${format}`, info.size, format, info);
      sound.built = sound.fresh = built;
      await this.add(sound, show);
      return '';
    } catch (e) {
      try {
        if (e instanceof (await engine()).TooLong) { this.long = [...this.long, new LongSound(file, await (await longEngine()).longInfo(file))]; return ''; }
      } catch { /* then it can't be read this way either */ }
      return `${file.name} could not be opened. ${(e as Error).message}`;
    }
  }
  remove(sound: Sound) {
    const at = this.items.indexOf(sound);
    if (sound === this.shown) this.chosen = this.items[at + 1] ?? this.items[at - 1] ?? null;
    this.items = this.items.filter((s) => s !== sound);
    sound.close();
    // Closed sound leaves memory, so what was copied from it goes too.
    if (this.clipboard?.from === sound.id || !this.items.length) this.clipboard = null;
    if (!this.items.length) soundPlayer.release();
    else void this.tidyClips();
  }
  clipboard = $state.raw<Clipboard | null>(null);
  async copy() {
    const sound = this.shown;
    sound?.apply(); // the times of a selection are those of what is heard
    const part = sound?.selection;
    if (!sound || !part) return;
    const clip = crypto.randomUUID();
    await (await engine()).copyPart(clip, sound.id, sound.state.ops, part.from, part.to);
    this.clipboard = { clip, seconds: part.to - part.from, from: sound.id };
    await this.tidyClips();
  }
  async cut() {
    const sound = this.shown;
    sound?.apply();
    const part = sound?.selection;
    if (!sound || !part || (part.from <= 0 && part.to >= sound.seconds)) return;
    await this.copy();
    sound.apply({ type: 'remove', ...part });
  }
  /** A part copied here wins over a picture left on the computer's clipboard, but not over a file of sound. */
  pastes(data: DataTransfer | null) {
    return !!this.clipboard && ![...(data?.files ?? [])].some((f) => /^(audio|video)\//.test(f.type));
  }
  /** Over the selected part, or else at the position. */
  paste() {
    const sound = this.shown, clip = this.clipboard;
    if (!sound || !clip) return;
    sound.apply();
    const { from, to } = sound.selection ?? { from: sound.time, to: sound.time };
    sound.apply({ type: 'paste', from, to, clip: clip.clip });
  }
  private async tidyClips() {
    const used = this.items.flatMap((s) => s.clips);
    if (this.clipboard) used.push(this.clipboard.clip);
    (await engine()).keepClips(used);
  }
  /** The order the open sounds are joined in, by id. Sounds not listed come last. */
  order = $state.raw<string[]>([]);
  get ordered() {
    const at = (s: Sound) => { const n = this.order.indexOf(s.id); return n < 0 ? this.order.length + this.items.indexOf(s) : n; };
    return [...this.items].sort((a, b) => at(a) - at(b));
  }
  move(sound: Sound, by: number) {
    const list = this.ordered.map((s) => s.id), at = list.indexOf(sound.id), to = at + by;
    if (to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to], list[at]];
    this.order = list;
  }
  combining = $state(false);
  /** A new sound made of others, as they are with their applied edits. */
  async combine(parts: { sound: Sound; offset?: number; db?: number }[], how: { mode: 'join'; fade: number } | { mode: 'mix' }, name: string): Promise<string> {
    this.combining = true;
    try {
      const id = crypto.randomUUID(), first = parts[0].sound;
      const made = await (await engine()).combineSounds(id, parts.map((p) => ({ sound: p.sound.id, ops: p.sound.state.ops, offset: p.offset ?? 0, db: p.db ?? 0 })), how);
      const size = made.length * made.channels * 2, seconds = made.length / made.rate;
      const sound = new Sound(id, `${name}.${first.format}`, size, first.format, { size, seconds, rate: made.rate, channels: made.channels, codec: 'pcm', bitrate: made.rate * made.channels * 16, tags: first.info.tags });
      sound.fresh = sound.built = true;
      await this.add(sound, true);
      return '';
    } catch (e) { return (e as Error).message; } finally { this.combining = false; }
  }
  private async add(sound: Sound, show: boolean) {
    await sound.draw();
    if (!sound.view) { sound.close(); throw new Error(sound.error); }
    const first = !this.items.length;
    this.items = [...this.items, sound];
    if (!this.shown || show) this.chosen = sound;
    if (first) this.use(sound);
  }
  /** Gives the first sound what was set while nothing was open. */
  private use(sound: Sound) {
    const { blank } = this, { tags } = blank.state;
    if (this.picked) sound.settings = blank.settings;
    if (tags) sound.setTags(tags);
    if (blank.state.output) { const { kbps, ...rest } = blank.settings; sound.choose(this.picked ? blank.settings : rest); }
    if (blank.draft) sound.try(blank.draft);
    this.blank = standIn();
    this.tried = {};
    this.picked = false;
  }
  /** Which of several sounds is being worked on, counted from 1, and how many there are. */
  batch = $state.raw<{ at: number; of: number } | null>(null);
  private cancelled = false;
  /** Makes each sound in turn, so that only one is held whole at a time. */
  private async each(list: Sound[]): Promise<(Result & { sound: Sound })[] | null> {
    this.cancelled = false;
    const made: (Result & { sound: Sound })[] = [];
    try {
      for (const [n, sound] of list.entries()) {
        this.batch = { at: n + 1, of: list.length };
        const r = await sound.make();
        if (sound !== this.shown) sound.rest();
        if (this.cancelled) return null;
        if (r) made.push({ ...r, sound });
      }
      return made;
    } finally { this.batch = null; }
  }
  /** Uses what one tool is set to on every sound, and makes them. What the other tool did to each stays. */
  async makeAll(tool: 'shrink' | 'convert') {
    const list = this.items, from = this.subject, { asks } = from;
    for (const sound of list) sound.choose(sound === from ? asks : tool === 'convert' ? { convert: true, format: asks.format, tags: asks.tags } : { smaller: true, mono: asks.mono, kbps: sound.info.bitrate ? nearRate(asks.kbps, sound.info.bitrate) : asks.kbps });
    await this.each(list);
  }
  /** Every sound that has changes, in one zip file. */
  async saveAll() {
    this.shown?.apply();
    for (const s of this.items) s.take();
    const list = this.items.filter((s) => s.changed), made = await this.each(list);
    if (!made?.length) return;
    try {
      give(await zipped(await Promise.all(made.map(async (m) => ({ name: m.name, data: new Uint8Array(await m.blob.arrayBuffer()) })))), 'sounds.zip');
      for (const m of made) m.sound.kept(m.state);
    } catch (e) { this.shown!.error = (e as Error).message; }
  }
  /** The same edit for every open sound, each undone on its own. */
  applyAll(op: SoundOp) {
    this.shown?.try(null);
    for (const s of this.items) s.apply(op);
  }
  stopAll() {
    this.cancelled = true;
    for (const s of this.items) if (s.working) s.stop();
  }
  record(clean: boolean) {
    void recorder.start(clean, async (made) => {
      const kind = made.type.includes('mp4') ? 'm4a' as const : 'ogg' as const;
      const problem = await this.open(new File([made], `recording.${kind}`), kind, true, true);
      if (problem) recorder.error = problem;
    });
  }
  undo() { this.shown?.undo(); }
  redo() { this.shown?.redo(); }
  save() { return this.shown?.save(); }
}
export const sounds = new Sounds();
