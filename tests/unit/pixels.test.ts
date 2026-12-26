import { describe, expect, it } from 'vitest';
import { unzlibSync } from 'fflate';
import { resample } from '../../src/lib/resample';
import { quantize } from '../../src/lib/quantize';
import { encodeIndexedPng, pngChunks } from '../../src/lib/png';
import { largestThatFits } from '../../src/lib/target';

function image(w: number, h: number, at: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(at(x, y), (y * w + x) * 4);
  return data;
}

describe('resample', () => {
  it('keeps a flat colour flat', () => {
    const out = resample(image(50, 40, () => [200, 100, 50, 255]), 50, 40, 13, 9);
    expect(out.length).toBe(13 * 9 * 4);
    for (let i = 0; i < out.length; i += 4) expect([...out.subarray(i, i + 4)]).toEqual([200, 100, 50, 255]);
  });
  it('does not bleed the colour of transparent pixels', () => {
    const out = resample(image(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 255, 0, 0])), 40, 40, 10, 10);
    for (let i = 0; i < out.length; i += 4) if (out[i + 3] > 8) expect(out[i + 1]).toBeLessThan(3);
  });
  it('averages fine detail instead of dropping it', () => {
    const out = resample(image(64, 64, (x) => (x % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255])), 64, 64, 16, 16);
    expect(out[(8 * 16 + 8) * 4]).toBeGreaterThan(110);
    expect(out[(8 * 16 + 8) * 4]).toBeLessThan(145);
  });
});

describe('quantize', () => {
  it('is exact when the image has few colours', () => {
    const src = image(10, 10, (x, y) => [x * 20, y * 20, 0, x === 0 ? 0 : 255]);
    const { palette, indices } = quantize(src, 10, 10, 256);
    for (let i = 0; i < 100; i++) {
      const c = [...palette.subarray(indices[i] * 4, indices[i] * 4 + 4)];
      if (src[i * 4 + 3] === 0) expect(c[3]).toBe(0);
      else expect(c).toEqual([...src.subarray(i * 4, i * 4 + 4)]);
    }
  });
  it('respects the colour limit and stays close to a gradient', () => {
    const w = 128, h = 128;
    const src = image(w, h, (x, y) => [x * 2, y * 2, 128, 255]);
    const { palette, indices } = quantize(src, w, h, 64);
    expect(palette.length / 4).toBeLessThanOrEqual(64);
    let error = 0, sum = 0, sumOut = 0;
    for (let i = 0; i < w * h; i++) {
      error += Math.abs(palette[indices[i] * 4] - src[i * 4]);
      sum += src[i * 4]; sumOut += palette[indices[i] * 4];
    }
    expect(error / (w * h)).toBeLessThan(16);
    expect(Math.abs(sum - sumOut) / (w * h)).toBeLessThan(1.5); // dithering keeps the average
  });
});

describe('png', () => {
  it('writes a valid indexed file', () => {
    const png = encodeIndexedPng(3, 2, new Uint8Array([1, 2, 3, 0, 9, 8, 7, 255]), new Uint8Array([0, 1, 0, 1, 0, 1]));
    const chunks = pngChunks(png);
    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
    expect([...unzlibSync(png.slice(chunks[3].start + 8, chunks[3].end - 4))]).toEqual([0, 0, 1, 0, 0, 1, 0, 1]);
  });
});

describe('largestThatFits', () => {
  const encode = async (q: number) => ({ size: q * 100 });
  it('finds the best quality under the limit in few tries', async () => {
    let tries = 0;
    const r = await largestThatFits(async (q) => (tries++, encode(q)), 5550, 1, 100);
    expect(r).toMatchObject({ value: 55, fits: true });
    expect(tries).toBeLessThanOrEqual(8);
  });
  it('needs only a few tries on sizes that grow like real files', async () => {
    for (const limit of [60_000, 200_000, 500_000, 900_000]) {
      let tries = 0;
      const real = async (q: number) => (tries++, { size: Math.round(40_000 * Math.exp(q * 0.035) + 300 * q) });
      const r = await largestThatFits(real, limit, 5, 95);
      expect(r.fits).toBe(true);
      expect(r.result.size).toBeGreaterThan(limit * 0.94);
      expect(tries, `${limit}`).toBeLessThanOrEqual(5);
    }
  });
  it('gives up after one try when asked to check the smallest first', async () => {
    let tries = 0;
    expect(await largestThatFits(async (q) => (tries++, encode(q)), 50, 1, 100, true)).toMatchObject({ value: 1, fits: false });
    expect(tries).toBe(1);
  });
  it('returns the smallest result when nothing fits', async () => {
    expect(await largestThatFits(encode, 50, 1, 100)).toMatchObject({ value: 1, fits: false });
  });
});
