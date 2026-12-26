import type { Doc, Settings } from '../lib/doc';
import { mimeType, type Output, type VideoFormat } from '../lib/files';
import type { VideoInfo } from '../lib/video';
import type { FromVideoWorker, ToVideoWorker, VideoJob, VideoMade, VideoOpened } from './video-protocol';
import VideoWorker from './video-worker?worker&inline';

export class Stopped extends Error {}
interface Watch { chunk?: (attempt: number, position: number, bytes: Uint8Array<ArrayBuffer>) => void; progress?: (share: number) => void; thumb?: (index: number, bitmap: ImageBitmap) => void; signal?: AbortSignal }

/** Browsers sometimes offer an encoder that then never answers, so a job that shows no sign of life is stopped. */
const patience = 30_000;

function run<T>(file: Blob, job: VideoJob, watch: Watch = {}): Promise<T> {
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
      if (m.type === 'read') file.slice(m.start, m.end).arrayBuffer().then((bytes) => post({ answer: m.id, bytes }, [bytes]), () => end(() => fail(new Error('The file could not be read. It may have been moved or changed. Open it again.'))));
      else if (m.type === 'progress') watch.progress?.(m.share);
      else if (m.type === 'chunk') watch.chunk?.(m.attempt, m.position, m.bytes);
      else if (m.type === 'thumb') watch.thumb?.(m.index, m.bitmap);
      else if (m.type === 'error') end(() => fail(new Error(m.message)));
      else end(() => done(m.result as T));
    };
    alive();
    post({ job, size: file.size });
  });
}

/** Closes the bitmap. */
function pictureFile(bitmap: ImageBitmap, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), type, 0.9));
}
export async function openVideo(file: Blob, kind: VideoFormat) {
  const { poster, ...rest } = await run<VideoOpened>(file, { type: 'open', kind });
  return { ...rest, poster: await pictureFile(poster, 'image/jpeg') };
}
export const videoFrame = async (file: Blob, time: number, doc: Doc, info: VideoInfo) => pictureFile(await run<ImageBitmap>(file, { type: 'frame', time, doc, info }), 'image/png');
export const videoThumbs = (file: Blob, count: number, height: number, thumb: (index: number, bitmap: ImageBitmap) => void, signal: AbortSignal) =>
  run<null>(file, { type: 'thumbs', count, height }, { thumb, signal });

export const videoType = (to: Output | VideoFormat) => (to === 'gif' ? mimeType('gif') : to === 'webm' || to === 'mkv' ? 'video/webm' : 'video/mp4');

// One at a time: a computer has only a few video encoders, and each uses a lot of memory.
let last: Promise<unknown> = Promise.resolve();
export function convertVideo(file: Blob, doc: Doc, info: VideoInfo, settings: Settings | null, progress: (share: number) => void, signal: AbortSignal): Promise<VideoMade & { blob: Blob }> {
  const mine = last.then(async () => {
    // Pieces are kept as Blobs, which the browser can move to disk. Some arrive again, to fill in sizes.
    let pieces = new Map<number, Blob>();
    const made = await run<VideoMade>(file, { type: 'convert', doc, info, settings }, {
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
  last = mine.catch(() => {});
  return mine;
}
