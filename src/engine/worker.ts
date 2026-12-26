import { defaultSettings, type Settings } from '../lib/doc';
import { stripMetadata } from '../lib/metadata';
import type { Output } from '../lib/files';
import { addWasm, encode, encodeAnimation, getWasm, pngExact } from './encode';
import { read } from './import';
import type { Made, Reply, Request } from './protocol';
import { join, render } from './render';

type Of<T extends Request['type']> = Extract<Request, { type: T }>;
const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
let held: ImageBitmap | null = null;

const pixels = (ctx: OffscreenCanvasRenderingContext2D) => {
  const { width, height } = ctx.canvas;
  return { data: ctx.getImageData(0, 0, width, height).data as Uint8ClampedArray, width, height };
};
const own = (bytes: Uint8Array) => bytes as Uint8Array<ArrayBuffer>;

async function runEncode(r: Of<'encode'>): Promise<Made> {
  const drawn = r.frames.map(({ bitmap, delay }) => {
    const p = pixels(render(bitmap, r.doc));
    bitmap.close();
    return { ...p, delay };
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
  const whole = render(r.bitmap, r.doc), { width: W, height: H } = whole.canvas, files: Uint8Array<ArrayBuffer>[] = [];
  const edge = (i: number, n: number, size: number) => Math.round((i * size) / n);
  for (let y = 0; y < r.rows; y++) for (let x = 0; x < r.columns; x++) {
    const x0 = edge(x, r.columns, W), y0 = edge(y, r.rows, H), w = edge(x + 1, r.columns, W) - x0, h = edge(y + 1, r.rows, H) - y0;
    const data = whole.getImageData(x0, y0, w, h).data as Uint8ClampedArray;
    files.push(own((await encode({ data, width: w, height: h }, r.to as Output, r.settings)).bytes));
  }
  return files;
}

async function runJoin(r: Of<'join'>) {
  const made = join(r.images.map(({ bitmap, doc }) => { const c = render(bitmap, doc); bitmap.close(); return c; }), r.options).map(pixels);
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
    if (r.type === 'join') return send({ id: r.id, ok: true, files: [await runJoin(r)] });
    if (r.bitmap) {
      held?.close();
      held = r.bitmap;
    }
    const preview = (render(held!, r.doc, r.maxSide).canvas as OffscreenCanvas).transferToImageBitmap();
    send({ id: r.id, ok: true, preview }, [preview]);
  } catch (e) {
    send({ id: r.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
