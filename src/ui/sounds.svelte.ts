import type { SoundInfo } from '../engine/sound';
import { outputName, type AudioFormat } from '../lib/files';
import { defaultSoundSettings, type SoundOp, type SoundSettings } from '../lib/sound';
import { download } from './store.svelte';

export type SoundTool = 'convert' | 'details' | 'cut' | 'volume' | 'fade' | 'speed' | 'reverse';
/** The sound engine is large, so it loads with the first sound. */
const engine = () => import('../engine/sound').catch(() => { throw new Error('The sound tools could not be loaded. Connect to the internet once, then reload.'); });
/** What was done to a sound: its edits, and the file asked for with Convert. */
interface State { ops: SoundOp[]; output: SoundSettings | null }
interface Result { state: State; blob: Blob; name: string }
/** How many points the drawing of a sound has. */
export const points = 1600;

export class Sound {
  readonly id: string;
  state = $state.raw<State>({ ops: [], output: null });
  private past = $state.raw<State[]>([]);
  private future = $state.raw<State[]>([]);
  /** An edit being tried out. It is heard and drawn, but not saved until it is applied. */
  draft = $state.raw<SoundOp | null>(null);
  /** The sound as it is heard now. */
  view = $state.raw<{ buffer: AudioBuffer; peaks: Float32Array } | null>(null);
  selection = $state.raw<{ from: number; to: number } | null>(null);
  time = $state(0);
  /** Taken from a video, so it can be saved without further edits. */
  fresh = $state(false);
  working = $state(false);
  progress = $state(0);
  error = $state('');
  result = $state.raw<Result | null>(null);
  private drawing: Promise<void> = Promise.resolve();
  private wanted = 0;
  private job: AbortController | null = null;
  constructor(id: string, readonly name: string, readonly size: number, readonly format: AudioFormat, readonly info: SoundInfo) { this.id = id; }

  /** Kept apart from the sound itself, which is let go while another is on screen. */
  private length = $state<number | null>(null);
  get seconds() { return this.length ?? this.info.seconds; }
  get edited() { return this.state.ops.length > 0; }
  get changed() { return this.fresh || this.edited || !!this.state.output; }
  get current() { return this.result?.state === this.state ? this.result : null; }
  get canUndo() { return !!this.draft || this.past.length > 0; }
  get canRedo() { return !this.draft && this.future.length > 0; }

  /** Works out the sound again after a change. */
  draw(wait = 0): Promise<void> {
    const mine = ++this.wanted;
    return (this.drawing = (async () => {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (mine !== this.wanted) return this.drawing;
      const ops = this.draft ? [...this.state.ops, this.draft] : this.state.ops;
      try {
        const view = await (await engine()).renderSound(this.id, this.info.rate, ops, points);
        if (mine !== this.wanted) return this.drawing;
        const at = soundPlayer.playing && sounds.chosen === this;
        this.view = view;
        this.length = view.buffer.duration;
        this.error = '';
        this.time = Math.min(this.time, view.buffer.duration);
        if (this.selection && this.selection.to > view.buffer.duration) this.selection = null;
        if (at) soundPlayer.play(this);
      } catch (e) { if (mine === this.wanted) this.error = (e as Error).message; }
    })());
  }
  private set(state: State) {
    this.job?.abort();
    this.state = state;
  }
  private change(state: State) {
    this.past = [...this.past.slice(-99), this.state];
    this.future = [];
    this.set(state);
  }
  try(op: SoundOp | null) { this.draft = op; void this.draw(120); }
  /** Makes an edit real: the one given, or the one being tried out. */
  apply(op = this.draft) {
    if (!op) return;
    this.draft = null;
    this.change({ ...this.state, ops: [...this.state.ops, op] });
    if (op.type === 'keep' || op.type === 'remove') { this.selection = null; this.time = op.type === 'remove' ? op.from : 0; }
    if (op.type === 'speed') this.selection = null;
    void this.draw();
  }
  undo() {
    if (this.draft) return this.try(null);
    const last = this.past.at(-1);
    if (!last) return;
    this.future = [...this.future, this.state];
    this.past = this.past.slice(0, -1);
    this.set(last);
    this.selection = null;
    void this.draw();
  }
  redo() {
    const next = this.future.at(-1);
    if (this.draft || !next) return;
    this.past = [...this.past, this.state];
    this.future = this.future.slice(0, -1);
    this.set(next);
    this.selection = null;
    void this.draw();
  }
  convert(output: SoundSettings | null) {
    this.change({ ...this.state, output });
    if (output) void this.make();
  }
  /** Without Convert, a sound keeps its kind of file, in high quality. */
  private get plain(): SoundSettings {
    const f = this.format, format = f === 'mp3' ? 'mp3' : f === 'm4a' || f === 'aac' ? 'm4a' : f === 'ogg' ? 'opus' : 'wav';
    return { format, kbps: Math.min(320, Math.max(192, Math.round(this.info.bitrate / 1000))), mono: false, tags: true };
  }
  async make(): Promise<Result | null> {
    if (this.current) return this.current;
    this.job?.abort();
    const job = this.job = new AbortController(), { state } = this, s = state.output ?? this.plain;
    this.working = true;
    this.progress = 0;
    this.error = '';
    try {
      await (this.view ? this.drawing : this.draw());
      if (job.signal.aborted || !this.view) return null;
      const kind = s.format === 'opus' ? 'ogg' : s.format, blob = await (await engine()).writeSound(this.view.buffer, s, this.info.tags, (p) => { if (this.job === job) this.progress = p; }, job.signal);
      if (this.job !== job || job.signal.aborted) return null;
      return (this.result = { state, blob, name: this.fresh ? `${this.name.replace(/\.[^.]+$/, '')}.${kind}` : outputName(this.name, kind) });
    } catch (e) {
      if (this.job === job && !job.signal.aborted) this.error = (e as Error).message;
      return null;
    } finally { if (this.job === job) { this.working = false; this.job = null; } }
  }
  /** Stops making a file. If it was being converted, that request goes too. */
  stop() {
    this.job?.abort();
    if (this.state.output) this.change({ ...this.state, output: null });
  }
  async save() {
    if (this.draft || !this.changed) return;
    const r = await this.make();
    if (!r) return;
    const url = URL.createObjectURL(r.blob);
    download(url, r.name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  /** Lets go of the edited sound while another is shown. It is worked out again when needed. */
  rest() { if (!this.working) { this.wanted++; this.view = null; } }
  close() {
    this.job?.abort();
    this.wanted++;
    this.view = this.result = null;
    void engine().then((e) => e.dropSound(this.id));
  }
}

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

function saved(): SoundSettings {
  try { return { ...defaultSoundSettings, ...JSON.parse(localStorage.getItem('sound') ?? '{}') as Partial<SoundSettings> }; } catch { return defaultSoundSettings; }
}
class Sounds {
  items = $state.raw<Sound[]>([]);
  private shown = $state.raw<Sound | null>(null);
  private open_ = $state<SoundTool>('cut');
  settings = $state.raw(saved());
  opening = $state(0);

  get chosen() { return this.shown; }
  set chosen(sound: Sound | null) { if (sound === this.shown) return; soundPlayer.pause(); this.leave(); this.shown?.rest(); this.shown = sound; if (sound && !sound.view) void sound.draw(); }
  get tool() { return this.open_; }
  set tool(tool: SoundTool) { if (tool !== this.open_) this.leave(); this.open_ = tool; }
  private leave() { if (this.shown?.draft) this.shown.try(null); }

  setOutput(change: Partial<SoundSettings>) {
    this.settings = { ...this.settings, ...change };
    try { localStorage.setItem('sound', JSON.stringify(this.settings)); } catch { /* not kept, still works */ }
  }
  /** Opens one file. Returns what went wrong, or nothing. */
  async open(file: File, format: AudioFormat, show: boolean): Promise<string> {
    this.opening++;
    try {
      const id = crypto.randomUUID(), info = await (await engine()).openSound(id, file), sound = new Sound(id, file.name || `pasted.${format}`, info.size, format, info);
      await sound.draw();
      if (!sound.view) throw new Error(sound.error);
      this.items = [...this.items, sound];
      if (!this.shown || show) this.chosen = sound;
      return '';
    } catch (e) { return `${file.name} could not be opened. ${(e as Error).message}`; } finally { this.opening--; }
  }
  remove(sound: Sound) {
    const at = this.items.indexOf(sound);
    if (sound === this.shown) this.chosen = this.items[at + 1] ?? this.items[at - 1] ?? null;
    this.items = this.items.filter((s) => s !== sound);
    sound.close();
    if (!this.items.length) soundPlayer.release();
  }
  undo() { this.shown?.undo(); }
  redo() { this.shown?.redo(); }
  save() { return this.shown?.save(); }
}
export const sounds = new Sounds();
