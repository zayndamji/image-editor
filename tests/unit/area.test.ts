import { expect, it } from 'vitest';
import { areaMask, mixByMask, type Area } from '../../src/lib/area';
import { boxArea } from '../../src/lib/area';
import type { Matrix } from '../../src/lib/geometry';

const same: Matrix = [1, 0, 0, 1, 0, 0];
const at = (mask: Uint8Array, w: number, x: number, y: number) => mask[y * w + x];
const box: Area = { ...boxArea(2, 3, 4, 5) };
const mask = (area: Area, w = 10, h = 10, m = same, pixels?: Uint8ClampedArray) => areaMask(area, { w, h, m, short: Math.min(w, h), pixels });

it('selects the inside of a box, following how the picture is placed', () => {
  const a = mask(box);
  expect([at(a, 10, 2, 3), at(a, 10, 5, 7), at(a, 10, 1, 3), at(a, 10, 6, 7), at(a, 10, 2, 8)]).toEqual([255, 255, 0, 0, 0]);
  const half = mask(box, 5, 5, [0.5, 0, 0, 0.5, 0, 0]);
  expect([at(half, 5, 1, 2), at(half, 5, 0, 0), at(half, 5, 2, 3)]).toEqual([255, 0, 255]);
});
it('gives part strength to pixels an edge crosses', () => {
  expect(at(mask(boxArea(0.5, 0, 3, 10)), 10, 0, 5)).toBeCloseTo(128, -1);
});
it('selects an oval, leaving the corners of its box', () => {
  const a = mask({ ...boxArea(0, 0, 100, 100), shape: 'oval' }, 100, 100);
  expect([at(a, 100, 50, 50), at(a, 100, 3, 3), at(a, 100, 1, 50)]).toEqual([255, 0, 255]);
});
it('selects a freehand shape', () => {
  const a = mask({ ...boxArea(0, 0, 10, 10), shape: 'free', points: [[0, 0], [10, 0], [0, 10]] });
  expect([at(a, 10, 1, 1), at(a, 10, 8, 8)]).toEqual([255, 0]);
});
it('inverts and softens', () => {
  const inverted = mask({ ...box, invert: true });
  expect([at(inverted, 10, 2, 3), at(inverted, 10, 0, 0)]).toEqual([0, 255]);
  const soft = mask({ ...boxArea(0, 0, 50, 100), feather: 50 }, 100, 100);
  expect(at(soft, 100, 2, 50)).toBe(255);
  expect(at(soft, 100, 49, 50)).toBeGreaterThan(90);
  expect(at(soft, 100, 49, 50)).toBeLessThan(165);
  expect(at(soft, 100, 98, 50)).toBe(0);
});
it('selects a similar color, connected to the clicked spot or anywhere', () => {
  // red, red, blue, red
  const pixels = new Uint8ClampedArray([200, 0, 0, 255, 190, 0, 0, 255, 0, 0, 200, 255, 200, 0, 0, 255]);
  const color: Area = { ...boxArea(0, 0, 0, 0), shape: 'color', color: '#c80000', tolerance: 10, connected: true, at: [0.5, 0.5] };
  expect([...mask(color, 4, 1, same, pixels)]).toEqual([255, 255, 0, 0]);
  expect([...mask({ ...color, connected: false }, 4, 1, same, pixels)]).toEqual([255, 255, 0, 255]);
});
it('keeps the old pixels outside the mask', () => {
  const before = new Uint8ClampedArray([10, 10, 10, 255, 10, 10, 10, 255, 10, 10, 10, 255]);
  const after = new Uint8ClampedArray([210, 210, 210, 255, 210, 210, 210, 255, 210, 210, 210, 255]);
  mixByMask(before, after, new Uint8Array([0, 255, 51]));
  expect([after[0], after[4], after[8]]).toEqual([10, 210, 50]);
});
