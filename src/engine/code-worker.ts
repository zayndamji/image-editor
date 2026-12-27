import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

export interface Found { format: string; text: string }

/** Finds QR codes and barcodes in a picture. One picture, then the worker is closed. */
self.onmessage = async ({ data: { bitmap, wasm } }: MessageEvent<{ bitmap: ImageBitmap; wasm: ArrayBuffer }>) => {
  try {
    await prepareZXingModule({ overrides: { wasmBinary: wasm }, fireImmediately: true });
    // Very large photos are made smaller, which also evens out their noise.
    const k = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height)), c = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.fillStyle = '#fff'; // clear areas would read as black
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(bitmap, 0, 0, c.width, c.height);
    bitmap.close();
    const found = await readBarcodes(x.getImageData(0, 0, c.width, c.height), { tryHarder: true, tryRotate: true, tryInvert: true, maxNumberOfSymbols: 20 });
    self.postMessage({ found: found.filter((f) => f.isValid).map((f) => ({ format: f.format, text: f.text })) });
  } catch { self.postMessage({ error: true }); }
};
