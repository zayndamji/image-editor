import { describe, expect, it } from 'vitest';
import { defaultDoc } from '../../src/lib/doc';
import { glow, look, rnd } from '../../src/lib/effects';
import { presetAdjust, presets } from '../../src/lib/presets';

const grey = (w: number, h: number, value: (x: number, y: number) => number) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = value(x, y); d.set([v, v, v, 255], (y * w + x) * 4); }
  return d;
};
const at = (d: Uint8ClampedArray, w: number, x: number, y: number) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
const duo = { dark: '#000080', light: '#ff8000' };

describe('new looks', () => {
  it('duotone paints dark parts one color and light parts the other', () => {
    const d = grey(2, 1, (x) => x * 255);
    look(d, 2, 1, 'duotone', 50, duo);
    expect([at(d, 2, 0, 0), at(d, 2, 1, 0)]).toEqual([[0, 0, 128, 255], [255, 128, 0, 255]]);
  });
  it('solarize turns over only what is above the split', () => {
    const d = grey(2, 1, (x) => (x ? 200 : 50));
    look(d, 2, 1, 'solarize', 50, duo);
    expect([d[0], d[4]]).toEqual([50, 55]);
  });
  it('halftone draws large dots for dark areas and none for white', () => {
    const black = grey(64, 64, () => 0), white = grey(64, 64, () => 255), mid = grey(64, 64, () => 128);
    for (const d of [black, white, mid]) look(d, 64, 64, 'halftone', 50, duo);
    const ink = (d: Uint8ClampedArray) => d.filter((_, i) => i % 4 === 0).reduce((n, v) => n + (255 - v), 0);
    expect(ink(white)).toBe(0);
    expect(ink(black)).toBeGreaterThan(ink(mid));
    expect(ink(mid)).toBeGreaterThan(0);
  });
  it('edges shows only where the picture changes, and emboss leaves flat areas grey', () => {
    const step = () => grey(16, 16, (x) => (x < 8 ? 0 : 255));
    const e = step(), m = step();
    look(e, 16, 16, 'edges', 50, duo);
    look(m, 16, 16, 'emboss', 50, duo);
    expect([at(e, 16, 2, 8)[0], at(e, 16, 13, 8)[0]]).toEqual([0, 0]);
    expect(at(e, 16, 8, 8)[0]).toBeGreaterThan(200);
    expect(at(m, 16, 2, 8)[0]).toBe(128);
    expect(at(m, 16, 8, 8)[0]).not.toBe(128);
  });
  it('glitch moves some bands sideways, the same way every time', () => {
    const one = grey(96, 96, (x) => x * 2), two = one.slice(), plain = one.slice();
    look(one, 96, 96, 'glitch', 80, duo);
    look(two, 96, 96, 'glitch', 80, duo);
    expect(one).toEqual(two);
    expect(one).not.toEqual(plain);
    expect(rnd(5)).toBe(rnd(5));
    expect(rnd(5)).toBeLessThanOrEqual(1);
  });
  it('glow only ever brightens', () => {
    const d = grey(32, 32, (x) => (x < 16 ? 20 : 240)), before = d.slice(), out = glow(d, 32, 32, 3, 80);
    expect(out.every((v, i) => v >= before[i])).toBe(true);
    expect(out[(16 * 32 + 14) * 4]).toBeGreaterThan(20);
  });
});

describe('filter presets', () => {
  it('give nothing when none is chosen, and weaken with their strength', () => {
    expect(presetAdjust(defaultDoc.effects)).toBeNull();
    expect(presets.length).toBeGreaterThanOrEqual(8);
    const full = presetAdjust({ ...defaultDoc.effects, preset: 'warm', strength: 100 })!, half = presetAdjust({ ...defaultDoc.effects, preset: 'warm', strength: 50 })!;
    expect(half.warmth).toBeCloseTo(full.warmth / 2);
    expect(half.hue).toBe(0);
  });
});
