import { execFileSync } from 'node:child_process';
import { writePsdUint8Array } from 'ag-psd';
import { describe, expect, it } from 'vitest';
import { openPsd } from '../../src/lib/psd';
import { openTiff } from '../../src/lib/tiff';
import { psdFile } from '../e2e/psd-file';

const buffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
/** Made by Pillow, which shares nothing with our reader. */
const tiff = (code: string) => buffer(execFileSync('python3', ['-I', '-c', `import io,sys\nfrom PIL import Image\nb=io.BytesIO()\n${code}\nsys.stdout.buffer.write(b.getvalue())`]));
const three = () => tiff("a=Image.new('RGB',(40,30),(255,0,0));a.save(b,'TIFF',save_all=True,compression='tiff_lzw',append_images=[Image.new('RGB',(20,50),(0,255,0)),Image.new('L',(60,10),128)])");

describe('TIFF pages', () => {
  it('lists every page and decodes the one asked for', () => {
    const file = openTiff(three());
    expect(file.parts.map((p) => [p.w, p.h])).toEqual([[40, 30], [20, 50], [60, 10]]);
    const second = file.pixels(1);
    expect([second.width, second.height, ...second.data.slice(0, 4)]).toEqual([20, 50, 0, 255, 0, 255]);
    expect([...file.pixels(2).data.slice(0, 4)]).toEqual([128, 128, 128, 255]);
  });
  it('refuses a chain of pages that loops, and cut-off files, with a plain error', () => {
    const whole = Buffer.from(three());
    const loop = Buffer.from(whole), first = loop.readUInt32LE(4), count = loop.readUInt16LE(first);
    loop.writeUInt32LE(first, first + 2 + count * 12);
    expect(() => openTiff(buffer(loop))).toThrow(/damaged/);
    for (let n = 0; n < whole.length; n += 11) {
      try { const f = openTiff(buffer(Buffer.from(whole.subarray(0, n)))); for (let i = 0; i < f.parts.length; i++) f.pixels(i); } catch (e) { expect((e as Error).message).toMatch(/TIFF/); }
    }
  });
  it('refuses a page too large to hold', () => {
    const big = Buffer.from(three()), first = big.readUInt32LE(4);
    for (let i = 0; i < big.readUInt16LE(first); i++) {
      const at = first + 2 + i * 12, tag = big.readUInt16LE(at);
      if (tag === 256 || tag === 257) { big.writeUInt16LE(4, at + 2); big.writeUInt32LE(60000, at + 8); }
    }
    expect(() => openTiff(buffer(big)).pixels(0)).toThrow(/too large/);
  });
});

const sample = () => psdFile(60, 40, [10, 20, 30], [
  { name: 'bottom', left: 0, top: 0, w: 60, h: 40, rgba: [255, 0, 0, 255] },
  { name: 'dot', left: 5, top: 6, w: 8, h: 4, rgba: [0, 255, 0, 128] },
  { name: 'off', left: -10, top: 0, w: 20, h: 10, rgba: [0, 0, 255, 255], hidden: true },
]);
describe('PSD files', () => {
  it('reads the flattened picture and each layer', () => {
    const file = openPsd(buffer(sample()));
    expect([file.w, file.h]).toEqual([60, 40]);
    const flat = file.flattened();
    expect([flat.width, flat.height, ...flat.data.slice(0, 4)]).toEqual([60, 40, 10, 20, 30, 255]);
    expect(file.parts.map((p) => [p.name, p.w, p.h, p.hidden])).toEqual([['bottom', 60, 40, false], ['dot', 8, 4, false], ['off', 20, 10, true]]);
    const dot = file.pixels(1);
    expect([dot.width, dot.height, ...dot.data.slice(0, 4)]).toEqual([8, 4, 0, 255, 0, 128]);
    expect([...file.pixels(2).data.slice(0, 4)]).toEqual([0, 0, 255, 255]);
  });
  it('reads packed files, as Photoshop writes them', () => {
    const image = (w: number, h: number, v: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : v)) });
    for (const psb of [false, true]) {
      const made = writePsdUint8Array({ width: 90, height: 70, imageData: image(90, 70, 9), children: [{ name: 'group', children: [{ name: 'inner', top: 2, left: 3, imageData: image(30, 20, 200) }] }] }, { compress: false, psb });
      const file = openPsd(made.slice().buffer);
      expect([...file.flattened().data.slice(-4)]).toEqual([9, 9, 9, 255]);
      expect(file.parts).toEqual([{ name: 'group / inner', w: 30, h: 20, hidden: false }]);
      expect([...file.pixels(0).data.slice(-4)]).toEqual([200, 200, 200, 255]);
      expect(() => openPsd(made.slice(0, made.length - 40).buffer)).toThrow(/damaged/);
    }
  });
  it('gives a plain error for cut-off files and for sizes too large', () => {
    const whole = sample();
    expect(() => openPsd(buffer(Buffer.from(whole.subarray(0, whole.length - 100))))).toThrow(/damaged/);
    for (let n = 0; n < whole.length; n += 97) {
      try { const f = openPsd(buffer(Buffer.from(whole.subarray(0, n)))); f.flattened(); for (let i = 0; i < f.parts.length; i++) f.pixels(i); } catch (e) { expect((e as Error).message).toMatch(/PSD/); }
    }
    const huge = Buffer.from(whole);
    huge.writeUInt32BE(30000, 14); huge.writeUInt32BE(30000, 18);
    expect(() => openPsd(buffer(huge))).toThrow(/too large/);
    expect(() => openPsd(new ArrayBuffer(10))).toThrow(/PSD/);
  });
});
