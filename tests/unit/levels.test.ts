import { describe, expect, it } from 'vitest';
import { adjust } from '../../src/lib/effects';
import { autoFix, histogram } from '../../src/lib/histogram';
import { defaultDoc } from '../../src/lib/doc';

const px = (...c: number[]) => new Uint8ClampedArray(c);
const zero = defaultDoc.adjust;
const run = (d: Uint8ClampedArray, change: Partial<typeof zero>) => { adjust(d, { ...zero, ...change }); return [...d]; };

describe('exposure, tint, whites, blacks and vibrance', () => {
  it('exposure multiplies the light, and black stays black', () => {
    const d = run(px(0, 0, 0, 255, 100, 100, 100, 255), { exposure: 50 });
    expect(d.slice(0, 3)).toEqual([0, 0, 0]);
    expect(d[4]).toBeGreaterThan(130);
    expect(run(px(100, 100, 100, 255), { exposure: -50 })[0]).toBeLessThan(80);
  });
  it('tint moves towards magenta when positive and green when negative', () => {
    const m = run(px(120, 120, 120, 255), { tint: 60 });
    expect(m[0]).toBeGreaterThan(m[1]);
    const g = run(px(120, 120, 120, 255), { tint: -60 });
    expect(g[1]).toBeGreaterThan(g[0]);
  });
  it('blacks and whites move the two ends', () => {
    expect(run(px(30, 30, 30, 255), { blacks: -60 })[0]).toBe(0);
    expect(run(px(0, 0, 0, 255), { blacks: 60 })[0]).toBeGreaterThan(20);
    expect(run(px(225, 225, 225, 255), { whites: 60 })[0]).toBe(255);
    expect(run(px(255, 255, 255, 255), { whites: -60 })[0]).toBeLessThan(235);
  });
  it('vibrance raises weak colors more than strong ones', () => {
    const spread = (d: number[]) => Math.max(d[0], d[1], d[2]) - Math.min(d[0], d[1], d[2]);
    const weak = run(px(120, 110, 100, 255), { vibrance: 80 }), strong = run(px(220, 60, 20, 255), { vibrance: 80 });
    expect(spread(weak) / 20).toBeGreaterThan(spread(strong) / 200);
    expect(spread(weak)).toBeGreaterThan(26);
    expect(run(px(100, 100, 100, 255), { vibrance: 80 }).slice(0, 3)).toEqual([100, 100, 100]);
  });
});

describe('histogram', () => {
  it('counts each channel and lightness, leaving clear pixels out', () => {
    const h = histogram(px(255, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9, 0));
    expect([h.red[255], h.red[0], h.green[0], h.light[0], h.total]).toEqual([1, 1, 2, 1, 2]);
  });
  it('automatic fix stretches a flat picture and leaves a full one almost alone', () => {
    const flat = new Uint8ClampedArray(400 * 4);
    for (let i = 0; i < 400; i++) flat.set([60 + (i % 120), 60 + (i % 120), 60 + (i % 120), 255], i * 4);
    const fix = autoFix(histogram(flat));
    expect(fix.blacks).toBeLessThan(-40);
    expect(fix.whites).toBeGreaterThan(40);
    const d = flat.slice();
    adjust(d, { ...zero, ...fix });
    const h = histogram(d), low = h.light.findIndex((n) => n > 0), high = 255 - [...h.light].reverse().findIndex((n) => n > 0);
    expect(low).toBeLessThan(20);
    expect(high).toBeGreaterThan(230);
    const full = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) full.set([i, i, i, 255], i * 4);
    const none = autoFix(histogram(full));
    expect(Math.abs(none.blacks) + Math.abs(none.whites) + Math.abs(none.brightness)).toBeLessThan(10);
  });
});
