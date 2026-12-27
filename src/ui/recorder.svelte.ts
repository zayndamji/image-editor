/** Records from the microphone. It is asked for only on a click, and let go as soon as recording ends. */
export type RecorderState = 'idle' | 'asking' | 'recording' | 'paused';

class Recorder {
  state = $state<RecorderState>('idle');
  /** How loud it is now, from 0 to 100, where 0 is 60 dB or more under full. */
  level = $state(0);
  seconds = $state(0);
  error = $state('');
  private stream: MediaStream | null = null;
  private media: MediaRecorder | null = null;
  private context: AudioContext | null = null;
  private chunks: Blob[] = [];
  private before = 0;
  private since = 0;
  private attempt = 0;
  private done: ((file: Blob) => void) | null = null;

  /** `clean` lets the browser take out noise and echo and even out the level. */
  async start(clean: boolean, finished: (file: Blob) => void) {
    if (this.state !== 'idle') return;
    this.error = '';
    this.state = 'asking';
    const mine = ++this.attempt;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: clean, noiseSuppression: clean, autoGainControl: clean } });
    } catch (e) {
      if (mine !== this.attempt) return;
      const name = (e as Error).name;
      this.state = 'idle';
      this.error = name === 'NotAllowedError' || name === 'SecurityError' ? 'The browser did not allow the microphone. Allow it for this site in the address bar or the browser settings, then try again.'
        : name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not be used. Another program may be holding it.';
      return;
    }
    // Stopped or left while the browser was still asking.
    if (mine !== this.attempt) { stream.getTracks().forEach((t) => t.stop()); return; }
    try {
      this.stream = stream;
      const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
      this.media = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 160_000 });
      this.done = finished;
      this.chunks = [];
      this.media.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
      this.media.start(1000);
      this.context = new AudioContext();
      void this.context.resume();
      const analyser = this.context.createAnalyser(), samples = new Float32Array(analyser.fftSize = 1024);
      this.context.createMediaStreamSource(stream).connect(analyser);
      this.before = 0;
      this.seconds = 0;
      this.since = performance.now();
      this.state = 'recording';
      const tick = () => {
        if (mine !== this.attempt) return;
        analyser.getFloatTimeDomainData(samples);
        let most = 0;
        for (const v of samples) most = Math.max(most, Math.abs(v));
        // Falls slowly, so that short sounds are still seen.
        this.level = Math.max(Math.round(Math.max(0, Math.min(1, 1 + (20 * Math.log10(most || 1e-6)) / 60)) * 100), this.level - 2);
        if (this.state === 'recording') this.seconds = this.before + (performance.now() - this.since) / 1000;
        requestAnimationFrame(tick);
      };
      tick();
    } catch {
      this.release();
      this.error = 'This browser can’t record sound.';
    }
  }
  pause() {
    if (this.state !== 'recording') return;
    this.media!.pause();
    this.before = this.seconds = this.before + (performance.now() - this.since) / 1000;
    this.state = 'paused';
  }
  resume() {
    if (this.state !== 'paused') return;
    this.media!.resume();
    this.since = performance.now();
    this.state = 'recording';
  }
  /** Ends the recording and hands it over. */
  stop() {
    const { media, done } = this;
    if (!media || !done) return this.cancel();
    const chunks = this.chunks;
    media.onstop = () => done(new Blob(chunks, { type: media.mimeType }));
    media.stop();
    this.release();
  }
  /** Throws the recording away. */
  cancel() {
    if (this.media) { this.media.ondataavailable = this.media.onstop = null; if (this.media.state !== 'inactive') this.media.stop(); }
    this.release();
  }
  private release() {
    this.attempt++;
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.context?.close();
    this.stream = this.media = this.context = this.done = null;
    this.chunks = [];
    this.state = 'idle';
    this.level = 0;
  }
}
export const recorder = new Recorder();
