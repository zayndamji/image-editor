import { capture, captureProblem, type Capture, type CaptureOptions } from '../engine/capture';
import { defaultDoc } from '../lib/doc';
import { detectFormat, isVideo } from '../lib/files';
import { editor, videoEngine } from './store.svelte';

/** The recording that is going on, if any. It goes on while other tools and tabs are used. */
class ScreenRecorder {
  state = $state<'idle' | 'asking' | 'recording' | 'paused' | 'saving'>('idle');
  seconds = $state(0);
  error = $state('');
  stream = $state.raw<MediaStream | null>(null);
  options = $state<CaptureOptions>({ what: 'screen', systemSound: true, microphone: false, corner: 'bottom-right', size: 20 });
  private now: Capture | null = null;
  private before = 0; private since = 0; private clock = 0;

  async start() {
    if (this.state !== 'idle') return;
    this.error = '';
    this.state = 'asking';
    const options = $state.snapshot(this.options);
    try {
      this.now = await capture(options, () => void this.stop());
      this.stream = this.now.stream;
      this.before = this.seconds = 0;
      this.go();
    } catch (e) { this.state = 'idle'; this.error = captureProblem(e, options.what) ?? ''; }
  }
  private go() {
    this.since = performance.now();
    this.state = 'recording';
    this.clock = window.setInterval(() => { this.seconds = this.before + (performance.now() - this.since) / 1000; }, 200);
  }
  pause() {
    if (this.state !== 'recording') return;
    this.now!.pause();
    clearInterval(this.clock);
    this.before = this.seconds = this.before + (performance.now() - this.since) / 1000;
    this.state = 'paused';
  }
  resume() { if (this.state === 'paused') { this.now!.resume(); this.go(); } }
  async stop() {
    const { now } = this;
    if (!now || (this.state !== 'recording' && this.state !== 'paused')) return;
    clearInterval(this.clock);
    this.state = 'saving';
    this.now = this.stream = null;
    try {
      const file = await withIndex(await now.stop()), [item] = await editor.open([file], true);
      if (item) item.fresh = true;
    } catch (e) { this.error = `The recording could not be opened. ${(e as Error).message}`; } finally { this.state = 'idle'; }
  }
  cancel() {
    clearInterval(this.clock);
    this.now?.cancel();
    this.now = this.stream = null;
    this.state = 'idle';
  }
}
export const screenRecorder = new ScreenRecorder();

/** A recorded file doesn't say how long it is, so players can't jump in it. Writing it again, without encoding, adds that. */
async function withIndex(raw: Blob): Promise<File> {
  const kind = detectFormat(new Uint8Array(await raw.slice(0, 1024).arrayBuffer())), name = `recording.${kind}`;
  if (!isVideo(kind)) throw new Error('Nothing was recorded.');
  try {
    const { openVideo, convertVideo } = await videoEngine(), { info } = await openVideo(raw, kind);
    return new File([(await convertVideo(raw, defaultDoc, info, null, () => {}, new AbortController().signal)).blob], name);
  } catch { return new File([raw], name); }
}
