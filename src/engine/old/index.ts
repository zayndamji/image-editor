/**
 * Opens older video files (AVI, WMV, FLV, MPEG and old codecs in MOV or MKV) by converting them once into a file the
 * rest of the editor already handles. Picture and sound are copied as they are where possible. It needs no screen.
 */
import { loadPart } from '../load';
import wasm from './ffmpeg.wasm?url';
import OldWorker from './worker?worker&inline';
import type { FromOldWorker, ToOldWorker } from './worker';

export class Stopped extends Error {}
export interface Converted { file: File; /** The kind of sound that had to be left out. */ lost: string | null }

/** A file that gets no further for this long is given up, so a damaged one can't hang. */
const patience = 30_000;
const types = { mp4: 'video/mp4', webm: 'video/webm', m4a: 'audio/mp4' };

/** FFmpeg, compiled once and only when such a file is opened. */
let compiled: Promise<WebAssembly.Module> | null = null;
const ffmpeg = () => (compiled ??= loadPart(wasm).then((bytes) => WebAssembly.compile(bytes)).catch(() => {
  compiled = null;
  throw new Error('Part of the editor could not be loaded. Connect to the internet once, then reload.');
}));

/** The original's name with the new ending. It never takes the original's exact name. */
function newName(name: string, kind: string) {
  const base = name.replace(/\.[^.]+$/, '') || 'video', next = `${base}.${kind}`;
  return next.toLowerCase() === name.toLowerCase() ? `${base}-converted.${kind}` : next;
}

export async function convertOld(file: File, progress: (share: number) => void, signal: AbortSignal): Promise<Converted> {
  const module = await ffmpeg();
  if (signal.aborted) throw new Stopped();
  return new Promise((done, fail) => {
    const worker = new OldWorker();
    // Kept as Blobs, which the browser can move to disk. Some parts arrive again, to fill in sizes.
    let made = new Blob([]), timer = 0, share = 0, seconds = 0;
    const end = (act: () => void) => { clearTimeout(timer); worker.terminate(); signal.removeEventListener('abort', stop); made = new Blob([]); act(); };
    const stop = () => end(() => fail(new Stopped()));
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => end(() => fail(new Error('It could not be converted. It may be damaged.'))), patience) as unknown as number; };
    signal.addEventListener('abort', stop);
    worker.onerror = (e) => { e.preventDefault(); end(() => fail(new Error('It is damaged, or needs more memory than the browser allows.'))); };
    worker.onmessage = ({ data: m }: MessageEvent<FromOldWorker>) => {
      if (m.type === 'progress') {
        // The same place again and again is not progress.
        if (m.share > share || m.seconds > seconds) { share = m.share; seconds = m.seconds; alive(); }
        progress(m.share);
        return;
      }
      alive();
      if (m.type === 'chunk') made = new Blob([made.slice(0, m.position), m.bytes, made.slice(m.position + m.bytes.length)]);
      else if (m.type === 'error') end(() => fail(new Error(m.message)));
      else {
        const result = { file: new File([made], newName(file.name, m.kind), { type: types[m.kind] }), lost: m.lost };
        end(() => done(result));
      }
    };
    alive();
    worker.postMessage({ file, wasm: module } satisfies ToOldWorker);
  });
}
