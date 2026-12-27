import { expect, it } from 'vitest';
import { defaultDoc } from '../../src/lib/doc';
import { recolor, removeColor, softenEdges } from '../../src/lib/effects';

const px = (...c: number[]) => new Uint8ClampedArray(c);

it('replaces a color and keeps its shading', () => {
  const d = px(200, 0, 0, 255, 180, 0, 0, 255, 0, 200, 0, 255);
  recolor(d, { on: true, from: '#c80000', to: '#0000c8', tolerance: 15 });
  expect([...d]).toEqual([0, 0, 200, 255, 0, 0, 180, 255, 0, 200, 0, 255]);
});
it('removes several colors at once', () => {
  const d = px(255, 255, 255, 255, 0, 0, 0, 255, 0, 200, 0, 255);
  removeColor(d, 3, 1, { ...defaultDoc.transparency.remove, on: true, edgesOnly: false, color: '#ffffff', more: ['#000000'] });
  expect([d[3], d[7], d[11]]).toEqual([0, 0, 255]);
});
it('softens edges inwards, leaving what was cleared clear', () => {
  const w = 17, d = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) d.set([10, 20, 30, x >= 6 ? 255 : 0], (y * w + x) * 4);
  softenEdges(d, w, w, 2);
  const alpha = (x: number) => d[(8 * w + x) * 4 + 3];
  expect(alpha(5)).toBe(0);
  expect(alpha(6)).toBeLessThan(230);
  expect(alpha(14)).toBe(255);
  expect(d[4 * 4]).toBe(10);
});
