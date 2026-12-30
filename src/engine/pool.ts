import avif from '@jsquash/avif/codec/enc/avif_enc.wasm?url';
import jpeg from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url';
import png from '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm?url';
import heic from 'libheif-js/libheif-wasm/libheif.wasm?url';
import jxlread from '@jsquash/jxl/codec/dec/jxl_dec.wasm?url';
import jxl from '@jsquash/jxl/codec/enc/jxl_enc.wasm?url';
import webp from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url';
import type { Area } from '../lib/area';
import type { Pieces } from '../lib/cuts';
import { writes } from '../lib/exif';
import { samePixels, type Doc, type FrameRef, type Settings } from '../lib/doc';
import { mimeType, type Output } from '../lib/files';
import type { JoinOptions } from '../lib/join';
import { canStrip } from '../lib/metadata';
import type { Upscaled } from './upscale';
import type { Codec, EncodeResult, Rare, RawPixels, Reply, Request, Still } from './protocol';
import { loadPart } from './load';
import { finished, playCount, shownFrame, still, stills, type Source } from './source';
import EngineWorker from './worker?worker&inline';

const urls: Record<Codec, string> = { jpeg, png, webp, avif, jxl, jxlread, heic };
const codecFor = (to: Output): Codec | null => (to === 'ico' ? 'png' : to === 'gif' || to === 'bmp' || to === 'tiff' ? null : to);
const loading = new Map<Codec, Promise<ArrayBuffer>>();
function wasm(codec: Codec | null): Promise<ArrayBuffer | null> {
  if (!codec) return Promise.resolve(null);
  let p = loading.get(codec);
  if (!p) {
    p = loadPart(urls[codec]).catch(() => {
      loading.delete(codec);
      throw new Error('Part of the editor could not be loaded. Connect to the internet once, then reload.');
    });
    loading.set(codec, p);
  }
  return p;
}

export class Cancelled extends Error {}
interface EncodeJob { limit: number | null; from: Source; to: Output; doc: Doc; settings: Settings; /** No compression was asked for. */ plain?: boolean }
interface Job { key: string; job: EncodeJob; done: (r: EncodeResult) => void; fail: (e: Error) => void }
interface Slot { worker: Worker; busy: Job | null; has: Set<Codec> }

let nextId = 1;
const slots: Slot[] = [];
const queue: Job[] = [];
const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

function start(slot: Slot, job: Job, bytes: ArrayBuffer | null, frames: Still[], original: ArrayBuffer | null, loops: number, details: ArrayBuffer | undefined) {
  const id = nextId++, { worker } = slot, { from, to, doc, settings, limit } = job.job, codec = codecFor(to);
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
      finish(null, { ...rest, blob: new Blob([made], { type: mimeType(to) }) });
    }
  };
  worker.onerror = (e) => {
    e.preventDefault();
    slots.splice(slots.indexOf(slot), 1);
    worker.terminate();
    finish(new Error('The image is too large for the memory this browser allows.'));
  };
  if (codec && bytes && !slot.has.has(codec)) {
    slot.has.add(codec);
    worker.postMessage({ type: 'wasm', codec, bytes } satisfies Request);
  }
  worker.postMessage({ type: 'encode', id, frames, original, canClean: canStrip(from.format), limit, to, doc, settings, loops, details, plain: job.job.plain } satisfies Request,
    [...frames.map((f) => f.bitmap), ...(original ? [original] : []), ...(details ? [details] : [])]);
}

/** Encoders never give memory back while their worker lives, so workers with nothing to do are stopped. */
export function releaseEncoders() {
  clearTimeout(resting);
  for (const slot of slots.filter((s) => !s.busy)) { slot.worker.terminate(); slots.splice(slots.indexOf(slot), 1); }
}
let resting: ReturnType<typeof setTimeout> | undefined;

function pump() {
  clearTimeout(resting);
  if (!queue.length) resting = setTimeout(releaseEncoders, 20_000);
  while (queue.length) {
    let slot = slots.find((s) => !s.busy);
    if (!slot) {
      if (slots.length >= size) return;
      slots.push((slot = { worker: new EngineWorker(), busy: null, has: new Set() }));
    }
    const job = queue.shift()!, at = slot;
    at.busy = job;
    const { from, to, doc } = job.job;
    // The original's bytes go along only when it could be kept as it is.
    const only = !!job.job.settings.still && from.frames > 1;
    Promise.all([wasm(codecFor(to)), stills(from, to, doc, job.job.settings.still), from.format === to && !only && samePixels(doc) ? from.source.arrayBuffer() : null, doc.animation.loops ?? playCount(from), writes(doc.meta) ? (from.original ?? from.source).arrayBuffer() : undefined]).then(
      ([bytes, frames, original, loops, details]) => { if (at.busy === job) start(at, job, bytes, frames, original, loops, details); else for (const f of frames) f.bitmap.close(); },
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
interface PreviewJob { from: Source; doc: Doc; /** Drawn in place of the frame the edits show, while an animation plays. */ picture?: Still; maxSide: number; mark?: Area | null; show: (b: ImageBitmap) => void; fail: (message: string) => void }
let painter: Worker | null = null, painting: PreviewJob | null = null, latest: PreviewJob | null = null;
let shown = { source: null as Blob | null, frame: 0 as FrameRef['at'], up: null as Upscaled | null }; // the image the painter already has

/** Forgets the image on screen, here and in the worker that draws it. */
export function releasePreview() {
  painter?.terminate();
  painter = painting = latest = null;
  shown = { source: null, frame: 0, up: null };
}
export function preview(job: PreviewJob) {
  latest?.picture?.bitmap.close(); // skipped
  latest = job;
  if (!painting) void paint();
}
async function paint() {
  painting = latest;
  latest = null;
  if (!painting) return;
  const { from, doc, maxSide, mark } = painting, frame = shownFrame(from, doc).at, up = from.upscaled?.(doc) ?? null;
  let image: Still | null = null;
  if (painting.picture) {
    image = painting.picture;
    shown.source = null; // the next picture that stands still is read again
  } else if (from.source !== shown.source || up !== shown.up || frame !== shown.frame) {
    const mine = painting;
    try { image = await still(from, doc, up); } catch {
      if (painting !== mine) return;
      mine.fail('The image could not be shown.');
      return void paint();
    }
    if (painting !== mine) { image.bitmap.close(); return; } // released meanwhile
    shown = { source: from.source, frame, up };
  }
  painter ??= new EngineWorker();
  painter.onmessage = ({ data }: MessageEvent<Reply>) => {
    const job = painting!;
    if (data.ok && 'preview' in data) { if (latest && latest.from !== job.from) data.preview.close(); else job.show(data.preview); }
    else if (!data.ok) { shown.source = null; job.fail(data.error); }
    void paint();
  };
  painter.onerror = (e) => {
    e.preventDefault();
    painter?.terminate();
    painter = shown.source = null;
    painting?.fail('The preview ran out of memory.');
    void paint();
  };
  painter.postMessage({ type: 'preview', id: 0, image, doc, maxSide, mark } satisfies Request, image ? [image.bitmap] : []);
}

/** One-off work in a worker of its own. */
async function task(codec: Codec | null, request: Request, transfer: Transferable[]): Promise<Extract<Reply, { ok: true }>> {
  const bytes = await wasm(codec), worker = new EngineWorker();
  try {
    return await new Promise((done, fail) => {
      worker.onmessage = ({ data }: MessageEvent<Reply>) => (data.ok ? done(data) : fail(new Error(data.error)));
      worker.onerror = (e) => { e.preventDefault(); fail(new Error('This is too large for the memory this browser allows.')); };
      if (codec && bytes) worker.postMessage({ type: 'wasm', codec, bytes } satisfies Request);
      worker.postMessage(request, transfer);
    });
  } finally { worker.terminate(); }
}
const files = (r: Extract<Reply, { ok: true }>) => ('files' in r ? r.files : []);

export async function readRare(format: Rare, bytes: ArrayBuffer): Promise<RawPixels> {
  const r = await task(format === 'heic' ? 'heic' : format === 'jxl' ? 'jxlread' : null, { type: 'import', id: 0, format, bytes }, [bytes]);
  if (!('pixels' in r)) throw new Error();
  return r.pixels;
}
export async function split(from: Source, doc: Doc, to: Output, settings: Settings, pieces: Pieces) {
  const image = await finished(from, doc);
  return files(await task(codecFor(to), { type: 'split', id: 0, image, to, doc, settings, pieces }, [image.bitmap]));
}
export async function join(list: { from: Source; doc: Doc }[], options: JoinOptions): Promise<Uint8Array<ArrayBuffer>> {
  const images = await Promise.all(list.map(async ({ from, doc }) => ({ image: await finished(from, doc), doc })));
  return files(await task('png', { type: 'join', id: 0, images, options }, images.map((i) => i.image.bitmap)))[0];
}
export async function icons(from: Source, doc: Doc, sizes: { size: number; background?: string }[]) {
  const image = await finished(from, doc);
  return files(await task('png', { type: 'icons', id: 0, image, doc, sizes }, [image.bitmap]));
}
