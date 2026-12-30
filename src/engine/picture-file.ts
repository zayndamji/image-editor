import PictureWorker from './picture-worker?worker&inline';

/**
 * Makes picture files in a worker. On the page itself, Chrome only encodes PNG and JPG when nothing else is going on,
 * and otherwise waits 6.7 seconds first. The worker is closed when it has had nothing to do for a while.
 */
let worker: Worker | null = null, count = 0, rest: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (blob: Blob | null) => void>();

function answer(id: number, blob: Blob | null) {
  waiting.get(id)?.(blob);
  waiting.delete(id);
  if (waiting.size) return;
  clearTimeout(rest);
  rest = setTimeout(() => { worker?.terminate(); worker = null; }, 1000);
}
function start(): Worker {
  const made = new PictureWorker();
  made.onmessage = ({ data: { id, blob } }) => answer(id, blob);
  made.onerror = () => { made.terminate(); if (worker === made) worker = null; for (const id of [...waiting.keys()]) answer(id, null); };
  return made;
}
/** The canvas as a picture file. This empties the canvas, which can then be drawn on again. */
export async function pictureFile(canvas: OffscreenCanvas, tooLarge = 'The picture could not be made.', type = 'image/png', quality?: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => {
    let bitmap: ImageBitmap;
    try { bitmap = canvas.transferToImageBitmap(); } catch { done(null); return; }
    clearTimeout(rest);
    waiting.set(++count, done);
    (worker ??= start()).postMessage({ id: count, bitmap, type, quality }, [bitmap]);
  });
  if (!blob) throw new Error(tooLarge);
  return blob;
}
/** A canvas with this drawn on it. Closes the bitmap. */
export function drawn(bitmap: ImageBitmap): OffscreenCanvas {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}
/**
 * The same picture, kept by the page. Chrome turns one that a worker made black soon after that worker has ended, and
 * drawing it is not enough, since that is put off: only taking it off the canvas copies it. Closes the bitmap.
 */
export const kept = (bitmap: ImageBitmap): ImageBitmap => drawn(bitmap).transferToImageBitmap();
