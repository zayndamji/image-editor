import heif from 'libheif-js/libheif-wasm/libheif.js';
import jxlFactory from '@jsquash/jxl/codec/dec/jxl_dec.js';
import { openTiff } from '../lib/tiff';
import type { Rare, RawPixels } from './protocol';

/** Reads formats that most browsers can't. */
export async function read(format: Rare, bytes: ArrayBuffer, wasm: ArrayBuffer | undefined): Promise<RawPixels> {
  if (format === 'jxl') {
    // The first picture only, if there are more.
    const image = (await jxlFactory({ wasmBinary: wasm! })).decode(bytes);
    if (!image) throw new Error('This JPEG XL file is damaged or of a kind that can’t be read.');
    return { data: image.data as Uint8ClampedArray<ArrayBuffer>, width: image.width, height: image.height, wide: false };
  }
  if (format === 'tiff') {
    // The largest page, since cameras also store small previews.
    const file = openTiff(bytes), largest = file.parts.reduce((best, p, i) => (p.w * p.h > file.parts[best].w * file.parts[best].h ? i : best), 0);
    return { ...file.pixels(largest), wide: false, count: file.parts.length };
  }
  const lib = await heif({ wasmBinary: wasm! }), images = new lib.HeifDecoder().decode(new Uint8Array(bytes)), image = images[0];
  if (!image) throw new Error('No image was found in this HEIC file.');
  const width = image.get_width(), height = image.get_height(), data = new Uint8ClampedArray(width * height * 4);
  await new Promise<void>((done, fail) => image.display({ data, width, height }, (r: unknown) => (r ? done() : fail(new Error('This HEIC file could not be read.')))));
  return { data, width, height, wide: isDisplayP3(new Uint8Array(bytes)), count: images.length };
}

/** iPhone photos use the wider Display P3 colours. Read as ordinary colours they would look dull. */
export function isDisplayP3(b: Uint8Array): boolean {
  const name = [...'Display P3'].map((c) => c.charCodeAt(0));
  const end = Math.min(b.length, 400_000); // profiles sit in the header
  for (let i = 0; i < end; i++) {
    if (b[i] !== name[0]) continue;
    if (name.every((c, j) => b[i + j] === c) || name.every((c, j) => b[i + j * 2] === c)) return true;
  }
  return false;
}
