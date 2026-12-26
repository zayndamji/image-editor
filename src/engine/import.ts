import heif from 'libheif-js/libheif-wasm/libheif.js';
import UTIF from 'utif2';
import type { RawPixels } from './protocol';

/** Reads formats that most browsers can't. */
export async function read(format: 'heic' | 'tiff', bytes: ArrayBuffer, wasm: ArrayBuffer | undefined): Promise<RawPixels> {
  if (format === 'tiff') {
    // The largest page, since cameras also store small previews.
    const pages = UTIF.decode(bytes).filter((p) => p.t256 && p.t257), page = pages.sort((a, b) => b.t256[0] * b.t257[0] - a.t256[0] * a.t257[0])[0];
    if (!page) throw new Error('No image was found in this TIFF.');
    UTIF.decodeImage(bytes, page);
    const data = new Uint8ClampedArray(UTIF.toRGBA8(page));
    if (data.length !== page.width * page.height * 4) throw new Error('This kind of TIFF is not supported.');
    return { data, width: page.width, height: page.height, wide: false };
  }
  const lib = await heif({ wasmBinary: wasm! }), image = new lib.HeifDecoder().decode(new Uint8Array(bytes))[0];
  if (!image) throw new Error('No image was found in this HEIC file.');
  const width = image.get_width(), height = image.get_height(), data = new Uint8ClampedArray(width * height * 4);
  await new Promise<void>((done, fail) => image.display({ data, width, height }, (r: unknown) => (r ? done() : fail(new Error('This HEIC file could not be read.')))));
  return { data, width, height, wide: isDisplayP3(new Uint8Array(bytes)) };
}

/** iPhone photos use the wider Display P3 colours. Read as ordinary colours they would look dull. */
function isDisplayP3(b: Uint8Array): boolean {
  const name = [...'Display P3'].map((c) => c.charCodeAt(0));
  const end = Math.min(b.length, 400_000); // profiles sit in the header
  for (let i = 0; i < end; i++) {
    if (b[i] !== name[0]) continue;
    if (name.every((c, j) => b[i + j] === c) || name.every((c, j) => b[i + j * 2] === c)) return true;
  }
  return false;
}
