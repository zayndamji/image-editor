import heic from 'libheif-js/libheif-wasm/libheif.wasm?url';
import type { Pictures } from '../lib/tiff';
import { loadPart } from './load';
import { pictureFile } from './picture-file';
import type { RawPixels } from './protocol';
import type { Holder, Message } from './several-worker';
import SeveralWorker from './several-worker?worker&inline';

export type { Holder };

/** A file that holds several pictures: TIFF pages, a HEIC burst or PSD layers. Close it to free its memory. */
export async function openSeveral(format: Holder, file: Blob) {
  const wasm = format === 'heic' ? await loadPart(heic).catch(() => { throw new Error('The HEIC reader could not be loaded. Connect to the internet once, then reload.'); }) : undefined;
  const bytes = await file.arrayBuffer(), worker = new SeveralWorker();
  let turn: Promise<unknown> = Promise.resolve();
  /** One request at a time, so that each answer belongs to its question. */
  function ask<T>(m: Message, transfer: Transferable[] = []): Promise<T> {
    const answer = turn.then(() => new Promise<T>((done, fail) => {
      const failed = (message: string) => { clearTimeout(limit); fail(new Error(message)); };
      const limit = setTimeout(() => { worker.terminate(); failed('This file took too long to read.'); }, 60_000);
      worker.onmessage = ({ data }) => { if (data.error) return failed(data.error); clearTimeout(limit); done(data); };
      worker.onerror = (e) => { e.preventDefault(); failed('This file is too large for the memory this browser allows.'); };
      worker.postMessage(m, transfer);
    }));
    turn = answer.then(() => {}, () => {});
    return answer;
  }
  const close = () => worker.terminate();
  let parts: Pictures['parts'];
  try { ({ parts } = await ask<{ parts: Pictures['parts'] }>({ type: 'open', format, bytes, wasm }, wasm ? [bytes, wasm] : [bytes])); } catch (e) { close(); throw e; }
  return {
    parts, close,
    /** A small bitmap to choose by. */
    thumb: async (index: number, max: number) => (await ask<{ bitmap: ImageBitmap }>({ type: 'picture', index, max })).bitmap,
    /** One picture as a PNG. -1 is a PSD flattened. */
    async png(index: number): Promise<Blob> {
      const { pixels: { data, width, height, wide } } = await ask<{ pixels: RawPixels }>({ type: 'picture', index });
      const c = new OffscreenCanvas(width, height);
      c.getContext('2d', { colorSpace: wide ? 'display-p3' : 'srgb' })!.putImageData(new ImageData(data, width, height, { colorSpace: wide ? 'display-p3' : 'srgb' }), 0, 0);
      return pictureFile(c, 'The picture is too large to make.');
    },
  };
}
