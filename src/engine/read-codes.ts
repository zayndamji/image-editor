import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url';
import CodeWorker from './code-worker?worker&inline';
import type { Found } from './code-worker';
import { loadPart } from './load';

export type { Found };

/** The codes in a picture file the browser can open. */
export async function readCodes(source: Blob): Promise<Found[]> {
  const bytes = await loadPart(wasm).catch(() => { throw new Error('The code reader could not be loaded. Connect to the internet once, then reload.'); });
  const bitmap = await createImageBitmap(source), worker = new CodeWorker();
  try {
    return await new Promise((done, fail) => {
      const failed = () => fail(new Error('This image could not be searched for codes.'));
      worker.onmessage = ({ data }) => (data.found ? done(data.found) : failed());
      worker.onerror = (e) => { e.preventDefault(); failed(); };
      worker.postMessage({ bitmap, wasm: bytes }, [bitmap, bytes]);
    });
  } finally { worker.terminate(); }
}
