import { expect, it } from 'vitest';
import { backgroundBlur, denoise, motionBlur, spinBlur, zoomBlur } from '../../src/lib/blurs';

/** A gray picture made from a function of the position. */
function make(w: number, h: number, value: (x: number, y: number) => number, alpha = 255) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = value(x, y); d.set([v, v, v, alpha], (y * w + x) * 4); }
  return d;
}
const at = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4];
const step = () => make(64, 64, (x) => (x < 32 ? 0 : 200));

it('blurs along the direction of the motion only', () => {
  const across = step(), down = step();
  motionBlur(across, 64, 64, 16, 0);
  motionBlur(down, 64, 64, 16, 90);
  expect(at(across, 64, 32, 30)).toBeGreaterThan(80);
  expect(at(across, 64, 32, 30)).toBeLessThan(130);
  expect([at(across, 64, 2, 30), at(across, 64, 60, 30)]).toEqual([0, 200]);
  expect([...down]).toEqual([...step()]);
});
it('blurs a slanted motion over its length', () => {
  const d = make(64, 64, (x, y) => (x === 32 && y === 32 ? 255 : 0));
  motionBlur(d, 64, 64, 20, 45);
  expect(at(d, 64, 32, 32)).toBeGreaterThan(8);
  expect(at(d, 64, 36, 36)).toBeGreaterThan(8);
  expect(at(d, 64, 36, 28)).toBe(0);
});
it('keeps the center of a zoom and a spin sharp, and smears further out', () => {
  const checks = () => make(101, 101, (x, y) => ((x >> 2) + (y >> 2)) % 2 * 240);
  for (const blur of [zoomBlur, spinBlur]) {
    const d = blur(checks(), 101, 101, 60, 0.5, 0.5);
    expect(Math.abs(at(d, 101, 50, 50) - at(checks(), 101, 50, 50))).toBeLessThan(8);
    expect(at(d, 101, 6, 49)).toBeGreaterThan(40);
    expect(at(d, 101, 6, 49)).toBeLessThan(200);
  }
});
it('leaves a flat picture as it is', () => {
  for (const d of [zoomBlur(make(40, 30, () => 99), 40, 30, 100, 0.2, 0.8), spinBlur(make(40, 30, () => 99), 40, 30, 100, 0.5, 0.5)])
    expect([...d]).toEqual([...make(40, 30, () => 99)]);
});
it('smooths noise but keeps a strong edge', () => {
  let seed = 7;
  const noisy = make(80, 80, (x) => { seed = (seed * 1103515245 + 12345) % 2147483648; return (x < 40 ? 60 : 190) + ((seed >> 16) % 25) - 12; });
  denoise(noisy, 80, 80, 60, 3);
  const spread = (x0: number) => {
    const v: number[] = [];
    for (let y = 10; y < 70; y++) for (let x = x0; x < x0 + 20; x++) v.push(at(noisy, 80, x, y));
    const mean = v.reduce((a, b) => a + b) / v.length;
    return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  };
  expect(spread(5)).toBeLessThan(3); // was about 7
  expect(at(noisy, 80, 41, 40) - at(noisy, 80, 38, 40)).toBeGreaterThan(110);
});
it('denoises the same across the strips it works in', () => {
  const d = make(20, 700, () => 100);
  denoise(d, 20, 700, 100, 4);
  expect(new Set(d.filter((_, i) => i % 4 === 0))).toEqual(new Set([100]));
});
it('blurs only outside the kept part, without taking its color along', () => {
  const w = 100, d = make(w, w, (x) => (x >= 40 && x < 60 ? 250 : x % 2 ? 100 : 0)), was = d.slice();
  const keep = new Uint8Array(w * w).map((_, i) => (i % w >= 40 && i % w < 60 ? 255 : 0));
  backgroundBlur(d, w, w, keep, 8);
  expect(at(d, w, 50, 50)).toBe(250);
  expect(at(d, w, 39, 50)).toBeLessThan(75);
  expect(at(d, w, 39, 50)).toBeGreaterThan(25);
  expect(Math.abs(at(d, w, 10, 50) - at(d, w, 11, 50))).toBeLessThan(12);
  expect(Math.abs(at(was, w, 10, 50) - at(was, w, 11, 50))).toBe(100);
});
