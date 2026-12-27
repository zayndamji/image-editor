import { Picture } from '../lib/doc';

/** Reads a picture the person chose to put on or behind an image, at most 1600 px. An <img> also reads SVG. */
export async function readPicture(file: File, longest = 1600): Promise<Picture> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = Math.min(1, longest / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return new Picture(crypto.randomUUID(), c.width, c.height, ctx.getImageData(0, 0, c.width, c.height).data as Uint8ClampedArray<ArrayBuffer>);
  } finally { URL.revokeObjectURL(url); }
}
