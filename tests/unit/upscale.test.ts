import { describe, expect, it } from 'vitest';
import { defaultDoc, type Doc } from '../../src/lib/doc';
import { layout } from '../../src/lib/layout';
import { covers, fillHidden, tooLarge, wanted } from '../../src/lib/upscale';
import { inUse, search } from '../../src/ui/tools';

const with_ = (scale: 1 | 2 | 4, more: Partial<Doc> = {}): Doc => ({ ...defaultDoc, upscale: { scale, model: 'best' }, ...more });
const crop = (x: number, y: number, w: number, h: number) => ({ ...defaultDoc.shape, crop: { x, y, w, h } });

describe('AI upscaler', () => {
  it('is a tool of its own', () => {
    expect(search('AI upscaler')[0].tool.id).toBe('upscale');
    expect(search('upscale')[0].tool.id).toBe('upscale');
    expect(inUse('upscale', with_(2))).toBe(true);
    expect(inUse('resize', with_(2))).toBe(false);
  });
  it('multiplies the size, before any resize', () => {
    expect(layout(with_(4), 300, 200).out).toEqual({ w: 1200, h: 800 });
    expect(layout(with_(2, { resize: { mode: 'percent', value: 50 } }), 300, 200).picture).toEqual({ w: 300, h: 200 });
    expect(layout(with_(2, { shape: crop(10, 10, 100, 50) }), 300, 200)).toMatchObject({ crop: { w: 100, h: 50 }, picture: { w: 200, h: 100 } });
  });
  it('works on the cropped part and a border the model needs', () => {
    expect(wanted(with_(2), 300, 200).rect).toEqual({ x: 0, y: 0, w: 300, h: 200 });
    expect(wanted(with_(2, { shape: crop(1000, 1000, 100, 50) }), 4000, 3000).rect).toEqual({ x: 968, y: 968, w: 164, h: 114 });
  });
  it('finds the cropped part of a turned image', () => {
    // Turned right, the top left of the picture was the bottom left of the original.
    const { rect } = wanted(with_(2, { shape: { ...crop(0, 0, 100, 50), turns: 1 } }), 4000, 3000);
    expect(rect).toEqual({ x: 0, y: 2868, w: 82, h: 132 });
  });
  it('is made again only when it no longer fits', () => {
    const made = wanted(with_(2, { shape: crop(500, 500, 400, 400) }), 4000, 3000);
    expect(covers(made, with_(2, { shape: crop(500, 500, 400, 400), adjust: { ...defaultDoc.adjust, contrast: 9 } }), 4000, 3000)).toBe(true);
    expect(covers(made, with_(2, { shape: crop(600, 600, 100, 100) }), 4000, 3000)).toBe(true);
    expect(covers(made, with_(2, { shape: crop(300, 500, 400, 400) }), 4000, 3000)).toBe(false);
    expect(covers(made, with_(4, { shape: crop(500, 500, 400, 400) }), 4000, 3000)).toBe(false);
    expect(covers(made, with_(2, { upscale: { scale: 2, model: 'fast' }, shape: crop(500, 500, 400, 400) }), 4000, 3000)).toBe(false);
  });
  it('refuses results that would not fit in memory', () => {
    expect(tooLarge(with_(2), 4000, 3000)).toBe(false);
    expect(tooLarge(with_(4), 4000, 3000)).toBe(true);
    expect(tooLarge(with_(4, { shape: crop(0, 0, 1000, 1000) }), 4000, 3000)).toBe(false);
  });
  it('spreads colours under clear pixels, so edges get no dark outline', () => {
    const px = new Uint8ClampedArray(5 * 4);
    px.set([200, 100, 50, 255], 0);
    fillHidden(px, 5, 1);
    expect([...px.slice(8, 12)]).toEqual([200, 100, 50, 0]);
  });
});
