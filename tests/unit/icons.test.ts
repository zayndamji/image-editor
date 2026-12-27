import { describe, expect, it } from 'vitest';
import { resizedSize } from '../../src/lib/geometry';
import { faviconFiles, faviconSizes, squarePixels } from '../../src/lib/icon';
import { nearest } from '../../src/lib/resample';

it('resizes by megapixels, keeping the shape', () => {
  expect(resizedSize(4000, 3000, { mode: 'megapixels', value: 3 })).toEqual({ w: 2000, h: 1500 });
  expect(resizedSize(100, 100, { mode: 'megapixels', value: 0.04 })).toEqual({ w: 200, h: 200 });
});
it('scales with sharp pixels, without new colors', () => {
  const d = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]), out = nearest(d, 2, 1, 4, 1);
  expect([...out]).toEqual([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255]);
});
describe('icons', () => {
  it('fits a wide picture into a square, clear or on a color', () => {
    const red = new Uint8ClampedArray(8 * 4 * 4).map((_, i) => (i % 4 === 0 || i % 4 === 3 ? 255 : 0));
    const clear = squarePixels({ data: red, width: 8, height: 4 }, 16);
    expect([clear[3], clear[(8 * 16 + 8) * 4]]).toEqual([0, 255]);
    const white = squarePixels({ data: red, width: 8, height: 4 }, 16, '#ffffff');
    expect([...white.slice(0, 4)]).toEqual([255, 255, 255, 255]);
  });
  it('makes a full set with the lines for the page and a manifest', () => {
    const pngs = new Map(faviconSizes.map((s) => [s, new Uint8Array([s & 255])]));
    const files = faviconFiles(pngs);
    expect(files.map((f) => f.name)).toEqual(['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'android-chrome-192x192.png', 'android-chrome-512x512.png', 'site.webmanifest', 'head.html']);
    const text = (name: string) => new TextDecoder().decode(files.find((f) => f.name === name)!.data);
    expect(text('head.html')).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">');
    expect(text('head.html')).toContain('<link rel="manifest" href="/site.webmanifest">');
    expect(JSON.parse(text('site.webmanifest')).icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512']);
    expect(files[0].data[4]).toBe(3); // three pictures in the .ico
  });
});
