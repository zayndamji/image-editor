import type { UpscaleModel, Wanted } from '../lib/upscale';
import best from './models/upscale-best.bin?url';
import fast from './models/upscale-fast.bin?url';
import UpscaleWorker from './upscale-worker?worker&inline';
import type { UpscaleJob, UpscaleReply } from './upscale-worker';

export interface Upscaled extends Wanted { pixels: ImageData }

let able: Promise<boolean> | null = null;
/** Whether this browser gives pages the use of the graphics card. */
export const canUpscale = () => (able ??= Promise.resolve(navigator.gpu?.requestAdapter()).then((a) => !!a, () => false));

const urls: Record<UpscaleModel, string> = { best, fast };
async function weights(model: UpscaleModel): Promise<ArrayBuffer> {
  try {
    const r = await fetch(urls[model]);
    if (r.ok) return await r.arrayBuffer();
  } catch { /* explained below */ }
  throw new Error('The AI upscaler could not be loaded. Connect to the internet once, then reload.');
}

/** A graphics driver sometimes never answers, so a job that shows no sign of life is stopped. */
const patience = 60_000;

async function run(source: Blob, want: Wanted, progress: (share: number) => void, signal: AbortSignal): Promise<Upscaled> {
  signal.throwIfAborted();
  const { rect: r, scale } = want, [model, bitmap] = await Promise.all([weights(want.model), createImageBitmap(source, r.x, r.y, r.w, r.h)]);
  signal.throwIfAborted();
  const worker = new UpscaleWorker();
  let timer = 0;
  try {
    const pixels = await new Promise<Uint8ClampedArray<ArrayBuffer>>((done, fail) => {
      const alive = () => { clearTimeout(timer); timer = window.setTimeout(() => fail(new Error('The graphics card stopped answering. Try the fast model, or a smaller crop.')), patience); };
      signal.addEventListener('abort', () => fail(signal.reason), { once: true });
      worker.onerror = (e) => { e.preventDefault(); fail(new Error('The AI upscaler could not start in this browser.')); };
      worker.onmessage = ({ data }: MessageEvent<UpscaleReply>) => {
        alive();
        if ('progress' in data) progress(data.progress); else if ('error' in data) fail(new Error(data.error)); else done(data.pixels);
      };
      alive();
      worker.postMessage({ model, bitmap, scale: scale as 2 | 4 } satisfies UpscaleJob, [model, bitmap]);
    });
    return { ...want, pixels: new ImageData(pixels, r.w * scale, r.h * scale) };
  } finally { clearTimeout(timer); worker.terminate(); }
}

/** One at a time: two would only share the graphics card. */
let line: Promise<unknown> = Promise.resolve();
export function upscaleImage(source: Blob, want: Wanted, progress: (share: number) => void, signal: AbortSignal): Promise<Upscaled> {
  const job = line.then(() => run(source, want, progress, signal));
  line = job.catch(() => {});
  return job;
}
