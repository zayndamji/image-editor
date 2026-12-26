import avif from '@jsquash/avif/codec/enc/avif_enc.wasm?url';
import jpeg from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url';
import png from '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm?url';
import webp from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url';
import { isUntouched, type Doc } from '../lib/doc';
import type { Output } from '../lib/files';
import type { EncodeResult, Reply, Request } from './protocol';
import EngineWorker from './worker?worker&inline';

const urls: Record<Output, string> = { jpeg, png, webp, avif };
const loading = new Map<Output, Promise<ArrayBuffer>>();
function wasm(format: Output) {
  let p = loading.get(format);
  if (!p) {
    p = fetch(urls[format]).then((r) => {
      if (!r.ok) throw new Error();
      return r.arrayBuffer();
    }).catch(() => {
      loading.delete(format);
      throw new Error('Part of the editor could not be loaded. Connect to the internet once, then reload.');
    });
    loading.set(format, p);
  }
  return p;
}

export class Cancelled extends Error {}
type EncodeJob = Omit<Extract<Request, { type: 'encode' }>, 'type' | 'id' | 'bitmap' | 'original'> & { source: Blob };
interface Job { key: string; job: EncodeJob; done: (r: EncodeResult) => void; fail: (e: Error) => void }
interface Slot { worker: Worker; busy: Job | null; has: Set<Output> }

let nextId = 1;
const slots: Slot[] = [];
const queue: Job[] = [];
const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

function start(slot: Slot, job: Job, codec: ArrayBuffer, bitmap: ImageBitmap, original: ArrayBuffer | null) {
  const id = nextId++, { worker } = slot;
  const finish = (error: Error | null, result?: EncodeResult) => {
    if (slot.busy !== job) return;
    slot.busy = null;
    if (error) job.fail(error); else job.done(result!);
    pump();
  };
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.id !== id) return;
    if (!data.ok) finish(new Error(data.error));
    else if ('encoded' in data) {
      const { bytes: made, ...rest } = data.encoded;
      finish(null, { ...rest, blob: new Blob([made], { type: `image/${job.job.to}` }) });
    }
  };
  worker.onerror = (e) => {
    e.preventDefault();
    slots.splice(slots.indexOf(slot), 1);
    worker.terminate();
    finish(new Error('The image is too large for the memory this browser allows.'));
  };
  if (!slot.has.has(job.job.to)) {
    slot.has.add(job.job.to);
    worker.postMessage({ type: 'wasm', format: job.job.to, bytes: codec } satisfies Request);
  }
  const { source: _, ...rest } = job.job;
  worker.postMessage({ type: 'encode', id, bitmap, original, ...rest } satisfies Request, original ? [bitmap, original] : [bitmap]);
}

function pump() {
  while (queue.length) {
    let slot = slots.find((s) => !s.busy);
    if (!slot) {
      if (slots.length >= size) return;
      slots.push((slot = { worker: new EngineWorker(), busy: null, has: new Set() }));
    }
    const job = queue.shift()!, at = slot;
    at.busy = job;
    const { source, from, to, doc } = job.job;
    // The original's bytes go along only when it could be kept as it is.
    Promise.all([wasm(to), createImageBitmap(source), from === to && isUntouched(doc) ? source.arrayBuffer() : null]).then(
      ([codec, bitmap, original]) => { if (at.busy === job) start(at, job, codec, bitmap, original); else bitmap.close(); },
      (e) => { if (at.busy === job) { at.busy = null; job.fail(e); pump(); } });
  }
}

/** Stops the job for this image, so a changed setting takes effect at once. */
export function cancel(key: string) {
  const waiting = queue.findIndex((j) => j.key === key);
  if (waiting >= 0) queue.splice(waiting, 1)[0].fail(new Cancelled());
  const slot = slots.find((s) => s.busy?.key === key);
  if (slot) {
    const job = slot.busy!;
    slot.busy = null;
    slot.worker.terminate();
    slots.splice(slots.indexOf(slot), 1);
    job.fail(new Cancelled());
    pump();
  }
}

export function encode(key: string, job: EncodeJob, urgent: boolean): Promise<EncodeResult> {
  cancel(key);
  return new Promise((done, fail) => {
    queue[urgent ? 'unshift' : 'push']({ key, job, done, fail });
    pump();
  });
}

// Previews use their own worker and skip ahead to the newest request.
interface PreviewJob { source: Blob; doc: Doc; maxSide: number; show: (b: ImageBitmap) => void; fail: (message: string) => void }
let painter: Worker | null = null, painting: PreviewJob | null = null, latest: PreviewJob | null = null;
let shown: Blob | null = null; // the image the painter already has

export function preview(job: PreviewJob) {
  latest = job;
  if (!painting) void paint();
}
async function paint() {
  painting = latest;
  latest = null;
  if (!painting) return;
  const { source, doc, maxSide } = painting;
  let bitmap: ImageBitmap | null = null;
  if (source !== shown) {
    try { bitmap = await createImageBitmap(source); } catch {
      painting.fail('The image could not be shown.');
      return void paint();
    }
    shown = source;
  }
  painter ??= new EngineWorker();
  painter.onmessage = ({ data }: MessageEvent<Reply>) => {
    const job = painting!;
    if (data.ok && 'preview' in data) { if (latest && latest.source !== job.source) data.preview.close(); else job.show(data.preview); }
    else if (!data.ok) { shown = null; job.fail(data.error); }
    void paint();
  };
  painter.onerror = (e) => {
    e.preventDefault();
    painter?.terminate();
    painter = shown = null;
    painting?.fail('The preview ran out of memory.');
    void paint();
  };
  painter.postMessage({ type: 'preview', id: 0, bitmap, doc, maxSide } satisfies Request, bitmap ? [bitmap] : []);
}
