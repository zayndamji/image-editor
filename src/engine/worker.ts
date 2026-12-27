import { defaultSettings, type Settings } from '../lib/doc';
import { stripMetadata } from '../lib/metadata';
import type { Output } from '../lib/files';
import { addWasm, encode, encodeAnimation, getWasm, pngExact } from './encode';
import { read } from './import';
import type { Made, Reply, Request, Still } from './protocol';
import { join, render } from './render';
import { edges } from '../lib/cuts';
import { squarePixels } from '../lib/icon';

type Of<T extends Request['type']> = Extract<Request, { type: T }>;
const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
let held: Still | null = null;

const pixels = (ctx: OffscreenCanvasRenderingContext2D) => {
  const { width, height } = ctx.canvas;
  return { data: ctx.getImageData(0, 0, width, height).data as Uint8ClampedArray, width, height };
};
const own = (bytes: Uint8Array) => bytes as Uint8Array<ArrayBuffer>;

async function runEncode(r: Of<'encode'>): Promise<Made> {
  const drawn = r.frames.map((f) => {
    const p = pixels(render(f, r.doc));
    f.bitmap.close();
    return { ...p, delay: f.delay };
  });
  const { width, height } = drawn[0];
  const out = drawn.length > 1 ? await encodeAnimation(drawn, width, height, r.settings) : await encode(drawn[0], r.to, r.settings, r.limit);
  if (r.original) {
    const original = stripMetadata(new Uint8Array(r.original), r.to);
    const good = r.settings.mode === 'quality' || original.length <= r.settings.targetKB * 1000;
    if (good && (original.length <= out.size || r.settings.mode === 'size')) {
      return { bytes: own(original), width, height, kept: true, value: out.value, fits: true, lowered: false, clean: r.canClean };
    }
  }
  return { bytes: own(out.bytes), width: out.width, height: out.height, kept: false, value: out.value, fits: out.fits, lowered: !!out.lowered, clean: true };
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
      const pixels = await read(r.format, r.bytes, getWasm('heic'));
      return send({ id: r.id, ok: true, pixels }, [pixels.data.buffer]);
    }
    if (r.type === 'split') return send({ id: r.id, ok: true, files: await runSplit(r) });
    if (r.type === 'icons') return send({ id: r.id, ok: true, files: await runIcons(r) });
    if (r.type === 'join') return send({ id: r.id, ok: true, files: [await runJoin(r)] });
    if (r.image) {
      held?.bitmap.close();
      held = r.image;
    }
    const preview = (render(held!, r.doc, r.maxSide).canvas as OffscreenCanvas).transferToImageBitmap();
    send({ id: r.id, ok: true, preview }, [preview]);
  } catch (e) {
    send({ id: r.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
