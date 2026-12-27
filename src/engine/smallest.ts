/** Puts our own AV1 encoder (`av1/`) where the video library would use the browser's. */
import { CustomVideoEncoder, EncodedPacket, registerEncoder, type VideoCodec, type VideoSample } from 'mediabunny';
import { av1Crf, av1Preset } from '../lib/video';
import { frameToI420 } from './av1/i420';
import { Av1Encoder } from './av1/scheduler';
import EncoderWorker from './av1/worker?worker&inline';

/**
 * Every AV1 encode in this worker is ours from now on. Each job has a worker of its own, and stopping it stops the
 * encoder's workers with it. `frames` is about how many the result has. Call `watch` to hear how far it is.
 */
export function useSmallest(wasm: WebAssembly.Module, fps: number, frames: number) {
  let report = (_: number) => {}, share = 0, heard = 0, beat: ReturnType<typeof setInterval> | undefined;
  // The page gives up on a job that says nothing for half a minute. At large sizes an encoder can work for longer than
  // that without a word, so this speaks for it, but not for ever.
  const listen = () => {
    heard = Date.now();
    beat ??= setInterval(() => { if (Date.now() - heard < 600_000) report(share); }, 10_000);
  };
  const rest = () => { clearInterval(beat); beat = undefined; };
  class Smallest extends CustomVideoEncoder {
    private encoder: Av1Encoder | null = null;
    private space: VideoColorSpaceInit | null = null;

    static supports(codec: VideoCodec) { return codec === 'av1'; }

    init() {
      if (typeof Worker === 'undefined') throw new Error('This browser can\'t run the slow encoder. Choose another format.');
    }

    async encode(sample: VideoSample, options: VideoEncoderEncodeOptions) {
      const { width, height } = this.config, frame = sample.toVideoFrame();
      const { data, color, space } = await frameToI420(frame, width, height).finally(() => frame.close());
      if (!this.encoder) {
        const { quantizer } = (options as { av1?: { quantizer?: number } }).av1!;
        this.space = space;
        listen();
        this.encoder = new Av1Encoder({
          config: { width, height, fps, color, crf: av1Crf(quantizer!), preset: av1Preset(width, height, frames) },
          wasm, frames, spawn: () => new EncoderWorker(), cores: navigator.hardwareConcurrency || 2,
          // Only some browsers say how much memory there is, and never more than 8 GB.
          memory: ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 8 ? 0.7e9 : 1.5e9,
          packet: ({ data, key, timestamp, duration }) => {
            // The first packet says what the decoder needs to know.
            const meta = this.space ? { decoderConfig: { codec: this.config.codec, codedWidth: width, codedHeight: height, colorSpace: this.space } } : undefined;
            this.space = null;
            this.onPacket(new EncodedPacket(data, key ? 'key' : 'delta', timestamp, duration), meta);
          },
          progress: (n) => { heard = Date.now(); report((share = Math.min(0.99, n / frames))); },
        });
      }
      await this.encoder.add(data, sample.timestamp, sample.duration);
    }

    async flush() { await this.encoder?.finish(); rest(); }
    close() { rest(); this.encoder?.close(); }
  }
  registerEncoder(Smallest);
  return {
    /** Sends progress to `to`, and gives the listener for the library's own progress, which runs far ahead. */
    watch(to: (share: number) => void) {
      report = to;
      return (_: number) => {};
    },
  };
}
