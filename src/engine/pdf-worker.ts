/** Runs pdf-write off the page. One job, then the page ends the worker, which frees its memory. */
import { build as write, formFields, imagesToPdf, type PdfSource, type Shrink } from './pdf-write';
import type { PdfState } from '../lib/pdf-state';

const shrink: Shrink = async (input, side, quality) => {
  let bitmap: ImageBitmap;
  try {
    bitmap = 'jpeg' in input ? await createImageBitmap(new Blob([input.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), { imageOrientation: 'none' })
      : await createImageBitmap(new ImageData(input.rgba, input.width, input.height));
  } catch { return null; } // a picture this browser can't read is left as it is
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
};
const build = (sources: PdfSource[], state: PdfState, pictures: Record<number, Uint8Array>) => write(sources, state, shrink, pictures);

const jobs = { build, formFields, imagesToPdf };
export type Jobs = typeof jobs;

onmessage = async ({ data }: MessageEvent<{ job: keyof Jobs; args: unknown[] }>) => {
  try {
    const run = jobs[data.job] as (...a: unknown[]) => Promise<unknown>;
    postMessage({ ok: true, result: await run(...data.args) });
  } catch (e) { postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) }); }
};
