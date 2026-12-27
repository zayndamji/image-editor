import { ALL_FORMATS, AudioSampleSink, BlobSource, Input, type AudioSample, type InputAudioTrack } from 'mediabunny';
import { SilenceFinder, type Span } from '../lib/audio/silence';
import { Resampler, type Channels } from '../lib/sound';

/** The samples of a decoded piece, one array for each channel. */
export const samplesOf = (s: AudioSample): Channels => Array.from({ length: s.numberOfChannels }, (_, planeIndex) => {
  const c = new Float32Array(s.numberOfFrames);
  s.copyTo(c, { planeIndex, format: 'f32-planar' });
  return c;
});

async function soundTrack(file: Blob): Promise<InputAudioTrack> {
  const track = await new Input({ formats: ALL_FORMATS, source: new BlobSource(file) }).getPrimaryAudioTrack().catch(() => null);
  if (!track) throw new Error('No sound was found in it.');
  if (!(await track.canDecode())) throw new Error(`This browser can't read ${(await track.getCodec())?.toUpperCase() ?? 'this kind of'} sound.`);
  return track;
}
export const soundSeconds = async (file: Blob) => (await soundTrack(file)).computeDuration();

/** Where its sound stays under `threshold` dB for at least `pause` seconds, in seconds from the start of the file. */
export async function quietSpans(file: Blob, threshold: number, pause: number, progress: (share: number) => void): Promise<Span[]> {
  const track = await soundTrack(file), seconds = await track.computeDuration();
  let finder: SilenceFinder | null = null, at = 0;
  for await (const s of new AudioSampleSink(track).samples()) {
    finder ??= new SilenceFinder(s.sampleRate, threshold, pause);
    // A gap in the sound is silent too.
    const gap = Math.round((s.timestamp - at) * s.sampleRate);
    if (gap > s.sampleRate / 100) finder.push([new Float32Array(gap)]);
    at = Math.max(at, s.timestamp) + s.duration;
    finder.push(samplesOf(s));
    s.close();
    progress(Math.min(1, at / seconds));
  }
  return finder?.end() ?? [];
}

/** Reads a sound file in stereo at a chosen rate, as many samples at a time as asked for, so a long one never fills the memory. */
export class SoundReader {
  private pieces: AsyncGenerator<Channels> | null = null;
  private left: Channels = [new Float32Array(0), new Float32Array(0)];
  constructor(private readonly file: Blob, private readonly rate: number, private readonly loop: boolean) {}
  private async *decode(): AsyncGenerator<Channels> {
    let resampler: Resampler | null = null, any = false;
    const track = await soundTrack(this.file);
    do {
      any = false;
      for await (const s of new AudioSampleSink(track).samples()) {
        const raw = samplesOf(s), from = s.sampleRate, both: Channels = [raw[0], raw[Math.min(1, raw.length - 1)].slice()];
        s.close();
        if (from !== this.rate) resampler ??= new Resampler(2, from, this.rate);
        any = true;
        yield resampler ? resampler.push(both) : both;
      }
      if (resampler) yield resampler.end();
      resampler = null;
    } while (this.loop && any);
  }
  /** The next samples. Silence once the sound is over. */
  async next(count: number): Promise<Channels> {
    const out: Channels = [new Float32Array(count), new Float32Array(count)];
    this.pieces ??= this.decode();
    for (let at = 0; at < count;) {
      if (!this.left[0].length) {
        const more = await this.pieces.next();
        if (more.done) break;
        this.left = more.value;
        continue;
      }
      const n = Math.min(count - at, this.left[0].length);
      out.forEach((c, i) => c.set(this.left[i].subarray(0, n), at));
      this.left = this.left.map((c) => c.subarray(n));
      at += n;
    }
    return out;
  }
}
