import { describe, expect, it } from 'vitest';
import { defaultDoc, type Doc } from '../../src/lib/doc';
import { apply, type Resize } from '../../src/lib/geometry';
import { fullMatrix, layout } from '../../src/lib/layout';

const exact = (value: number, height: number, fit: Resize['fit'], more: Partial<Doc> = {}): Doc => ({ ...defaultDoc, resize: { mode: 'exact', value, height, fit }, ...more });

describe('an exact size', () => {
  it('stretches', () => {
    expect(layout(exact(100, 100, 'stretch'), 400, 200)).toMatchObject({ crop: { w: 400, h: 200 }, inner: { w: 100, h: 100 }, out: { w: 100, h: 100 } });
  });
  it('fills it, cutting the same from both sides', () => {
    const doc = exact(100, 100, 'cover');
    expect(layout(doc, 400, 200)).toMatchObject({ crop: { x: 100, y: 0, w: 200, h: 200 }, picture: { w: 100, h: 100 }, out: { w: 100, h: 100 } });
    expect(apply(fullMatrix(doc, 400, 200), 200, 100)).toEqual({ x: 50, y: 50 });
  });
  it('fits inside it, with the same space on both sides', () => {
    const doc = exact(100, 100, 'contain');
    expect(layout(doc, 400, 200)).toMatchObject({ inner: { w: 100, h: 50 }, space: { x: 0, y: 25 }, picture: { w: 100, h: 100 } });
    expect(apply(fullMatrix(doc, 400, 200), 0, 0)).toEqual({ x: 0, y: 25 });
  });
  it('works on the crop, and with a frame around it', () => {
    const doc = exact(100, 100, 'cover', { shape: { ...defaultDoc.shape, crop: { x: 10, y: 10, w: 40, h: 80 } }, frame: { ...defaultDoc.frame, padding: 10 } });
    expect(layout(doc, 400, 200)).toMatchObject({ crop: { x: 10, y: 30, w: 40, h: 40 }, out: { w: 120, h: 120 } });
  });
});
