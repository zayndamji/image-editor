import { resample } from '../lib/resample';
import { fillHidden } from '../lib/upscale';
import { upscale } from './upscale-gpu';

export interface UpscaleJob { model: ArrayBuffer; bitmap: ImageBitmap; scale: 2 | 4 }
export type UpscaleReply = { progress: number } | { pixels: Uint8ClampedArray<ArrayBuffer> } | { error: string };
const send = (reply: UpscaleReply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });

self.onmessage = async ({ data: { model, bitmap, scale } }: MessageEvent<UpscaleJob>) => {
  try {
    const { width: w, height: h } = bitmap, ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const px = ctx.getImageData(0, 0, w, h).data as Uint8ClampedArray;
    // The model knows only colour, so transparency is enlarged the ordinary way.
    let clear: Uint8ClampedArray | null = null;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { clear = px.slice(); break; }
    if (clear) fillHidden(px, w, h);
    const pixels = await upscale(model, px, w, h, scale, (progress) => send({ progress }));
    if (clear) { const a = resample(clear, w, h, w * scale, h * scale); for (let i = 3; i < pixels.length; i += 4) pixels[i] = a[i]; }
    send({ pixels }, [pixels.buffer]);
  } catch (e) {
    send({ error: e instanceof RangeError ? 'The result is too large for the memory this browser allows. Crop first, or choose 2×.' : e instanceof Error ? e.message : String(e) });
  }
};
