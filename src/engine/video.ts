import webpWasm from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url';
import { drawn, kept, pictureFile } from './picture-file';
import type { Span } from '../lib/audio/silence';
import type { Doc, Settings } from '../lib/doc';
import { mimeType, type Output, type VideoFormat } from '../lib/files';
import { ShakePath } from '../lib/steady';
import type { SlideOptions } from '../lib/slides';
import type { VideoInfo } from '../lib/video';
import type { Shaking, SlideMusic, Turn, FromVideoWorker, ToVideoWorker, JoinPart, VideoJob, VideoMade, VideoOpened } from './video-protocol';
import { loadPart } from './load';
import av1 from './av1/svt-av1.wasm?url';
import VideoWorker from './video-worker?worker&inline';

export class Stopped extends Error {}
interface Watch { chunk?: (attempt: number, position: number, bytes: Uint8Array<ArrayBuffer>) => void; progress?: (share: number) => void; thumb?: (index: number, bitmap: ImageBitmap) => void; signal?: AbortSignal }

/** Browsers sometimes offer an encoder that then never answers, so a job that shows no sign of life is stopped. */
const patience = 30_000;

function run<T>(file: Blob | Blob[], job: VideoJob, watch: Watch = {}): Promise<T> {
  const files = Array.isArray(file) ? file : [file];
  return new Promise((done, fail) => {
    const worker = new VideoWorker(), post = (m: ToVideoWorker, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
    let timer = 0;
    const end = (act: () => void) => { clearTimeout(timer); worker.terminate(); watch.signal?.removeEventListener('abort', stop); act(); };
    const stop = () => end(() => fail(new Stopped()));
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => end(() => fail(new Error('The video part of this browser stopped answering. Try again, or use another browser.'))), patience) as unknown as number; };
    if (watch.signal?.aborted) return stop();
    watch.signal?.addEventListener('abort', stop);
    worker.onerror = (e) => { e.preventDefault(); end(() => fail(new Error('This video needs more memory than the browser allows.'))); };
    worker.onmessage = ({ data: m }: MessageEvent<FromVideoWorker>) => {
      alive();
      if (m.type === 'read') files[m.file].slice(m.start, m.end).arrayBuffer().then((bytes) => post({ answer: m.id, bytes }, [bytes]), () => end(() => fail(new Error('The file could not be read. It may have been moved or changed. Open it again.'))));
      else if (m.type === 'progress') watch.progress?.(m.share);
      else if (m.type === 'chunk') watch.chunk?.(m.attempt, m.position, m.bytes);
      else if (m.type === 'thumb') watch.thumb?.(m.index, kept(m.bitmap));
      else if (m.type === 'error') end(() => fail(new Error(m.message)));
      else end(() => done(m.result as T));
    };
    alive();
    post({ job, sizes: files.map((f) => f.size) });
  });
}

export async function openVideo(file: Blob, kind: VideoFormat) {
  const { poster, ...rest } = await run<VideoOpened>(file, { type: 'open', kind });
  return { ...rest, poster: await pictureFile(drawn(poster), undefined, 'image/jpeg', 0.9) };
}
export const soundLength = (file: Blob) => run<number>([], { type: 'sound', file });
export const videoFrame = async (file: Blob, time: number, doc: Doc, info: VideoInfo, type: 'image/png' | 'image/jpeg' = 'image/png') => pictureFile(drawn(await run<ImageBitmap>(file, { type: 'frame', time, doc, info })), undefined, type, 0.9);
/**
 * Gives `use` one frame after another, drawn on a canvas that is used again for the next. They come a few at a time, so
 * that slow saving doesn't fill the memory.
 */
export async function videoFrames(file: Blob, times: number[], doc: Doc, info: VideoInfo, width: number, use: (index: number, frame: OffscreenCanvas) => Promise<void> | void, signal: AbortSignal) {
  const canvas = new OffscreenCanvas(1, 1), ctx = canvas.getContext('2d')!, few = 12;
  for (let from = 0; from < times.length; from += few) {
    const got: { index: number; bitmap: ImageBitmap }[] = [];
    await run<null>(file, { type: 'frames', times: times.slice(from, from + few), width, doc, info }, { signal, thumb: (index, bitmap) => got.push({ index: from + index, bitmap }) });
    for (const { index, bitmap } of got) {
      signal.throwIfAborted();
      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) { canvas.width = bitmap.width; canvas.height = bitmap.height; }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      await use(index, canvas);
    }
  }
  canvas.width = canvas.height = 0;
}
export const videoThumbs = (file: Blob, count: number, height: number, thumb: (index: number, bitmap: ImageBitmap) => void, signal: AbortSignal) =>
  run<null>(file, { type: 'thumbs', count, height }, { thumb, signal });

export const videoType = (to: Output | VideoFormat) => (to === 'gif' || to === 'webp' ? mimeType(to) : to === 'webm' || to === 'mkv' ? 'video/webm' : 'video/mp4');

// One at a time: a computer has only a few video encoders, and each uses a lot of memory.
let last: Promise<unknown> = Promise.resolve();
type Finished = VideoMade & { blob: Blob };
function make(file: Blob | Blob[], job: VideoJob, progress: (share: number) => void, signal: AbortSignal): Promise<Finished> {
  const mine = last.then(async () => {
    // Pieces are kept as Blobs, which the browser can move to disk. Some arrive again, to fill in sizes.
    let pieces = new Map<number, Blob>();
    const made = await run<VideoMade>(file, job, {
      progress, signal,
      chunk(attempt, position, bytes) {
        const had = pieces.get(attempt) ?? new Blob([]);
        pieces.set(attempt, new Blob([had.slice(0, position), bytes, had.slice(position + bytes.length)]));
      },
    });
    const blob = new Blob([pieces.get(made.attempt)!], { type: videoType(made.to) });
    pieces = new Map();
    return { ...made, blob };
  });
  last = mine.then(() => {}, () => {}); // not the result itself, which would stay in memory
  return mine;
}
/** Our own AV1 encoder, compiled once and only when asked for. */
let encoder: Promise<WebAssembly.Module> | null = null;
const av1Encoder = () => (encoder ??= loadPart(av1).then((bytes) => WebAssembly.compile(bytes)).catch(() => {
  encoder = null;
  throw new Error('Part of the editor could not be loaded. Connect to the internet once, then reload.');
}));
export async function convertVideo(file: Blob, doc: Doc, info: VideoInfo, settings: Settings | null, progress: (share: number) => void, signal: AbortSignal) {
  const wasm = settings?.video.format === 'smallest' ? await av1Encoder() : undefined;
  const webp = settings?.video.format === 'webp' ? await loadPart(webpWasm).catch(() => { throw new Error('Part of the editor could not be loaded. Connect to the internet once, then reload.'); }) : undefined;
  return make(file, { type: 'convert', doc, info, settings, av1: wasm, webp }, progress, signal);
}
/** Puts clips after each other in one video, in high quality. */
export const joinVideos = (clips: ({ file: Blob } & JoinPart)[], { turn, seconds }: { turn: Turn; seconds: number }, progress: (share: number) => void, signal: AbortSignal) =>
  make(clips.map((c) => c.file), { type: 'join', parts: clips.map(({ doc, info }) => ({ doc, info })), turn, seconds }, progress, signal);
/** Makes a video of pictures, one after another. */
export const makeSlides = (pictures: Blob[], options: SlideOptions, music: SlideMusic | null, progress: (share: number) => void, signal: AbortSignal) =>
  make([], { type: 'slides', pictures, options, music }, progress, signal);
export const findQuiet = (file: Blob, threshold: number, pause: number, progress: (share: number) => void, signal: AbortSignal) =>
  run<Span[]>([], { type: 'quiet', file, threshold, pause }, { progress, signal });
export const findScenes = (file: Blob, sensitivity: number, progress: (share: number) => void, signal: AbortSignal) => run<number[]>(file, { type: 'scenes', sensitivity }, { progress, signal });
export async function measureShaking(file: Blob, progress: (share: number) => void, signal: AbortSignal) {
  const { times, motions } = await run<Shaking>(file, { type: 'shake' }, { progress, signal });
  return new ShakePath(crypto.randomUUID(), times, motions);
}
