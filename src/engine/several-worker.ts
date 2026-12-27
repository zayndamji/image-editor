import heif from 'libheif-js/libheif-wasm/libheif.js';
import { openPsd } from '../lib/psd';
import { MOST_PIXELS, openTiff, type Pictures } from '../lib/tiff';
import { isDisplayP3 } from './import';

export type Holder = 'tiff' | 'heic' | 'psd';
export type Message =
  | { type: 'open'; format: Holder; bytes: ArrayBuffer; wasm?: ArrayBuffer }
  /** `index` -1 is the flattened picture of a PSD. With `max`, a small bitmap comes back instead of pixels. */
  | { type: 'picture'; index: number; max?: number };

type Decoded = ReturnType<Pictures['pixels']>;
let parts: Pictures['parts'] = [], wide = false, decode: (index: number) => Decoded | Promise<Decoded>;

async function open({ format, bytes, wasm }: Extract<Message, { type: 'open' }>) {
  if (format !== 'heic') {
    const file = format === 'tiff' ? openTiff(bytes) : openPsd(bytes);
    parts = file.parts;
    decode = (i) => (i < 0 ? (file as ReturnType<typeof openPsd>).flattened() : file.pixels(i));
    return;
  }
  const lib = await heif({ wasmBinary: wasm! }), images = new lib.HeifDecoder().decode(new Uint8Array(bytes));
  if (!images.length) throw new Error('No image was found in this HEIC file.');
  wide = isDisplayP3(new Uint8Array(bytes));
  parts = images.map((image: { get_width(): number; get_height(): number }, i: number) => ({ name: `Picture ${i + 1}`, w: image.get_width(), h: image.get_height(), hidden: false }));
  decode = async (i) => {
    const { w: width, h: height } = parts[i];
    if (!(width * height <= MOST_PIXELS)) throw new Error('This picture is too large to open.');
    const data = new Uint8ClampedArray(width * height * 4);
    await new Promise<void>((done, fail) => images[i].display({ data, width, height }, (r: unknown) => (r ? done() : fail(new Error('This HEIC picture could not be read.')))));
    return { data, width, height };
  };
}

self.onmessage = async ({ data: m }: MessageEvent<Message>) => {
  try {
    if (m.type === 'open') {
      await open(m);
      return self.postMessage({ parts });
    }
    const made = await decode(m.index), space = wide ? 'display-p3' : 'srgb';
    if (!m.max) return self.postMessage({ pixels: { ...made, wide } }, { transfer: [made.data.buffer] });
    const k = Math.min(1, m.max / Math.max(made.width, made.height));
    const bitmap = await createImageBitmap(new ImageData(made.data, made.width, made.height, { colorSpace: space }), { resizeWidth: Math.max(1, Math.round(made.width * k)), resizeHeight: Math.max(1, Math.round(made.height * k)), resizeQuality: 'high' });
    self.postMessage({ bitmap }, { transfer: [bitmap] });
  } catch (e) { self.postMessage({ error: e instanceof Error && e.message.endsWith('.') ? e.message : 'This file is damaged or too large to open.' }); }
};
