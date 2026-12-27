import { describe, expect, it } from 'vitest';
import { encodeBmp, encodeIco } from '../../src/lib/bmp';
import { imageFromText, detectFormat } from '../../src/lib/files';
import { encodeGif } from '../../src/lib/gif';
import { arrange } from '../../src/lib/join';

const solid = (w: number, h: number, c: number[]) => new Uint8ClampedArray(w * h * 4).map((_, i) => c[i % 4]);

describe('BMP and ICO', () => {
  it('writes rows from the bottom up, padded to four bytes', () => {
    const b = encodeBmp(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]), 1, 2), v = new DataView(b.buffer);
    expect(detectFormat(b)).toBe('bmp');
    expect([v.getUint32(2, true), v.getInt32(18, true), v.getInt32(22, true), v.getUint16(28, true)]).toEqual([62, 1, 2, 24]);
    expect([...b.slice(54)]).toEqual([255, 0, 0, 0, 0, 0, 255, 0]); // blue, then red, each as BGR and one pad byte
  });
  it('writes an icon list that points at each PNG', () => {
    const b = encodeIco([{ size: 16, png: new Uint8Array([1, 2]) }, { size: 256, png: new Uint8Array([3]) }]), v = new DataView(b.buffer);
    expect(detectFormat(b)).toBe('ico');
    expect([v.getUint16(4, true), b[6], b[22]]).toEqual([2, 16, 0]);
    expect([b[v.getUint32(18, true)], b[v.getUint32(34, true)]]).toEqual([1, 3]);
  });
});

describe('GIF', () => {
  const frames = [solid(20, 10, [255, 0, 0, 255]), solid(20, 10, [0, 0, 255, 255])];
  it('writes one or more frames', () => {
    const one = encodeGif([{ data: frames[0], delay: 0 }], 20, 10, { colors: 256 }), two = encodeGif(frames.map((data) => ({ data, delay: 100 })), 20, 10, { colors: 256 });
    expect(detectFormat(one)).toBe('gif');
    const count = (b: Uint8Array) => b.reduce((n, v, i) => n + (v === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 4 ? 1 : 0), 0);
    expect(count(two)).toBe(2);
  });
  it('spends few bytes on parts that do not move', () => {
    let seed = 1;
    const noisy = new Uint8ClampedArray(100 * 100 * 4).map((_, i) => (i % 4 === 3 ? 255 : (seed = (seed * 16807) % 2147483647) & 255));
    const moved = new Uint8ClampedArray(noisy);
    moved.set([1, 2, 3], 0);
    const size = (n: number) => encodeGif(Array.from({ length: n }, (_, i) => ({ data: (i % 2 ? moved : noisy).slice(), delay: 50 })), 100, 100, { colors: 64 }).length;
    expect(size(6)).toBeLessThan(size(1) * 1.5);
  });
});

describe('arrange', () => {
  const sizes = [{ w: 400, h: 200 }, { w: 100, h: 100 }];
  it('lines images up at the same height without enlarging', () => {
    expect(arrange(sizes, { layout: 'row', gap: 0, columns: 2 })).toEqual({ w: 300, h: 100, boxes: [{ x: 0, y: 0, w: 200, h: 100 }, { x: 200, y: 0, w: 100, h: 100 }] });
  });
  it('stacks at the same width', () => {
    expect(arrange(sizes, { layout: 'column', gap: 0, columns: 1 })).toMatchObject({ w: 100, h: 150 });
  });
  it('centres images in equal grid cells, with gaps around', () => {
    const a = arrange([sizes[0], sizes[0], sizes[1]], { layout: 'grid', gap: 10, columns: 2 });
    expect(a).toMatchObject({ w: 860, h: 460 }); // 10% of the 200 px cell height is 20
    expect(a.boxes[2]).toEqual({ x: 20 + 150, y: 240 + 50, w: 100, h: 100 });
  });
  it('stays within what a browser can draw', () => {
    const a = arrange(Array.from({ length: 30 }, () => ({ w: 4000, h: 3000 })), { layout: 'row', gap: 0, columns: 1 });
    expect(Math.max(a.w, a.h)).toBeLessThanOrEqual(16000);
    expect(a.w * a.h).toBeLessThanOrEqual(101e6);
  });
});

describe('imageFromText', () => {
  it('reads data URIs and bare Base64, and ignores other text', () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(detectFormat(imageFromText(`data:image/png;base64,${png}`)!)).toBe('png');
    expect(detectFormat(imageFromText(png.slice(0, 40) + '\n' + png.slice(40))!)).toBe('png');
    expect(detectFormat(imageFromText('data:image/svg+xml,%3Csvg xmlns="x"/%3E')!)).toBe('svg');
    expect(imageFromText('hello there')).toBeNull();
    expect(imageFromText('aGVsbG8gdGhlcmU=')).toBeNull();
  });
});
