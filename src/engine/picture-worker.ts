/** Turns pictures into files. See `picture-file.ts`. */
self.onmessage = async ({ data: { id, bitmap, type, quality } }: MessageEvent<{ id: number; bitmap: ImageBitmap; type: string; quality?: number }>) => {
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(bitmap);
    self.postMessage({ id, blob: await canvas.convertToBlob({ type, quality }) });
  } catch { self.postMessage({ id, blob: null }); }
};
