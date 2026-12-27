import { defaultSettings, type Settings } from '../lib/doc';
import { stripMetadata } from '../lib/metadata';
import type { Output } from '../lib/files';
import { addWasm, encode, encodeAnimation, getWasm, pngExact } from './encode';
import { read } from './import';
import type { Made, Reply, Request, Still } from './protocol';
import { join, render } from './render';
import { edges } from '../lib/cuts';
import { mergeRepeats } from '../lib/animation';
import { addDetails, chosen, readDetails, takesDetails, writeExif, type Details } from '../lib/exif';
import { squarePixels } from '../lib/icon';

type Of<T extends Request['type']> = Extract<Request, { type: T }>;
const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
let held: Still | null = null;

const pixels = (ctx: OffscreenCanvasRenderingContext2D) => {
  const { width, height } = ctx.canvas;
  return { data: ctx.getImageData(0, 0, width, height).data as Uint8ClampedArray, width, height };
};
const own = (bytes: Uint8Array) => bytes as Uint8Array<ArrayBuffer>;

/** The original file without its details, then with the chosen ones. */
function keptOriginal(r: Of<'encode'>, details: Details | null) {
  const stripped = stripMetadata(new Uint8Array(r.original!), r.to);
  return details && takesDetails(r.to) ? addDetails(stripped, r.to, details, r.doc.meta, details.orientation) : stripped;
}

async function runEncode(r: Of<'encode'>): Promise<Made> {
  const details = r.details ? readDetails(new Uint8Array(r.details)) : null;
  // Only the details change: the pixels of the original are kept as they are.
  if (details && r.original && r.plain && takesDetails(r.to)) {
    const bytes = own(keptOriginal(r, details)), { width, height } = r.frames[0].bitmap;
    for (const f of r.frames) f.bitmap.close();
    return { bytes, width, height, kept: true, value: 0, fits: true, lowered: false, clean: true, ...(r.frames.length > 1 && { frames: r.frames.length }) };
  }
  // Pictures are written without details, so room is left for them under a size limit.
  const extra = details && takesDetails(r.to) ? writeExif(chosen(details, r.doc.meta))?.length ?? 0 : 0;
  const settings = extra ? { ...r.settings, targetKB: Math.max(1, r.settings.targetKB - (extra + 40) / 1000) } : r.settings;
  const drawn = r.frames.map((f) => {
    const p = pixels(render(f, r.doc));
    f.bitmap.close();
    return { ...p, delay: f.delay };
  });
  const { width, height } = drawn[0];
  const moving = drawn.length > 1 && r.doc.animation.unique ? mergeRepeats(drawn) : drawn;
  const out = drawn.length > 1 ? await encodeAnimation(moving, width, height, settings, r.to, r.loops, r.limit) : await encode(drawn[0], r.to, settings, r.limit);
  if (details && takesDetails(r.to)) { out.bytes = addDetails(out.bytes, r.to, details, r.doc.meta); out.size = out.bytes.length; }
  if (r.original) {
    const original = keptOriginal(r, details);
    const good = r.settings.mode === 'quality' || original.length <= r.settings.targetKB * 1000;
    if (good && (original.length <= out.size || r.settings.mode === 'size')) {
      return { bytes: own(original), width, height, kept: true, value: out.value, fits: true, lowered: false, clean: r.canClean };
    }
  }
  return { bytes: own(out.bytes), width: out.width, height: out.height, kept: false, value: out.value, fits: out.fits, lowered: !!out.lowered, clean: true, ...(moving.length > 1 && { frames: moving.length }) };
}

async function runSplit(r: Of<'split'>) {
  const whole = render(r.image, r.doc), { width: W, height: H } = whole.canvas, files: Uint8Array<ArrayBuffer>[] = [];
  const at = edges(r.pieces, W, H);
  for (let y = 0; y < at.y.length - 1; y++) for (let x = 0; x < at.x.length - 1; x++) {
    const x0 = at.x[x], y0 = at.y[y], w = at.x[x + 1] - x0, h = at.y[y + 1] - y0;
    const data = whole.getImageData(x0, y0, w, h).data as Uint8ClampedArray;
    files.push(own((await encode({ data, width: w, height: h }, r.to as Output, r.settings)).bytes));
  }
  return files;
}

async function runIcons(r: Of<'icons'>) {
  const whole = pixels(render(r.image, r.doc)), files: Uint8Array<ArrayBuffer>[] = [];
  r.image.bitmap.close();
  for (const { size, background } of r.sizes) files.push(own(await pngExact({ data: squarePixels(whole, size, background), width: size, height: size })));
  return files;
}

async function runJoin(r: Of<'join'>) {
  const made = join(r.images.map(({ image, doc }) => { const c = render(image, doc); image.bitmap.close(); return c; }), r.options).map(pixels);
  if (r.options.layout !== 'animation') return own(await pngExact(made[0]));
  const { width, height } = made[0];
  const settings: Settings = { ...defaultSettings, format: 'gif', mode: 'quality', colors: 256 };
  return own((await encodeAnimation(made.map(({ data }) => ({ data, delay: r.options.delay })), width, height, settings)).bytes);
}

self.onmessage = async ({ data: r }: MessageEvent<Request>) => {
  if (r.type === 'wasm') return void addWasm(r.codec, r.bytes);
  try {
    if (r.type === 'encode') {
      const encoded = await runEncode(r);
      return send({ id: r.id, ok: true, encoded }, [encoded.bytes.buffer]);
    }
    if (r.type === 'import') {
      const pixels = await read(r.format, r.bytes, getWasm(r.format === 'jxl' ? 'jxlread' : 'heic'));
      return send({ id: r.id, ok: true, pixels }, [pixels.data.buffer]);
    }
    if (r.type === 'split') return send({ id: r.id, ok: true, files: await runSplit(r) });
    if (r.type === 'icons') return send({ id: r.id, ok: true, files: await runIcons(r) });
    if (r.type === 'join') return send({ id: r.id, ok: true, files: [await runJoin(r)] });
    if (r.image) {
      held?.bitmap.close();
      held = r.image;
    }
    const preview = (render(held!, r.doc, r.maxSide, r.mark).canvas as OffscreenCanvas).transferToImageBitmap();
    send({ id: r.id, ok: true, preview }, [preview]);
  } catch (e) {
    send({ id: r.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
