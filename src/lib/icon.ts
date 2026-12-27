// Website icons: one square picture in the sizes browsers and phones ask for.
import { encodeIco } from './bmp';
import { hexToRgb } from './effects';
import { resample } from './resample';

/** Sizes that can go into an .ico file. */
export const icoSizes = [16, 24, 32, 48, 64, 128, 256];
export const faviconSizes = [16, 32, 48, 180, 192, 512];

/** The whole picture, centred in a square of `size`. Around and behind it is clear, or `background`. */
export function squarePixels(p: { data: Uint8ClampedArray; width: number; height: number }, size: number, background?: string): Uint8ClampedArray {
  const k = size / Math.max(p.width, p.height), w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k));
  const small = resample(p.data, p.width, p.height, w, h), out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < h; y++) out.set(small.subarray(y * w * 4, (y + 1) * w * 4), ((y + ((size - h) >> 1)) * size + ((size - w) >> 1)) * 4);
  if (background) {
    const rgb = hexToRgb(background);
    for (let i = 0; i < out.length; i += 4) {
      const a = out[i + 3] / 255;
      for (let c = 0; c < 3; c++) out[i + c] = out[i + c] * a + rgb[c] * (1 - a);
      out[i + 3] = 255;
    }
  }
  return out;
}

const head = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
`;
const manifest = JSON.stringify({ name: '', short_name: '', icons: [192, 512].map((s) => ({ src: `/android-chrome-${s}x${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })), display: 'standalone' }, null, 2);

/** The files of a full set, from a PNG of each size in `faviconSizes`. */
export function faviconFiles(pngs: Map<number, Uint8Array>): { name: string; data: Uint8Array }[] {
  const png = (size: number) => pngs.get(size)!, text = new TextEncoder();
  return [
    { name: 'favicon.ico', data: encodeIco([16, 32, 48].map((size) => ({ size, png: png(size) }))) },
    { name: 'favicon-16x16.png', data: png(16) },
    { name: 'favicon-32x32.png', data: png(32) },
    { name: 'apple-touch-icon.png', data: png(180) },
    { name: 'android-chrome-192x192.png', data: png(192) },
    { name: 'android-chrome-512x512.png', data: png(512) },
    { name: 'site.webmanifest', data: text.encode(manifest) },
    { name: 'head.html', data: text.encode(head) },
  ];
}
