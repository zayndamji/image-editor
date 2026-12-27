import { expect, it } from 'vitest';
import type { HideBox } from '../../src/lib/doc';
import { boundsOf, outline, reshape } from '../../src/lib/outline';

const box: HideBox = { id: 1, x: 10, y: 20, w: 40, h: 20, style: 'solid', color: '#000000', strength: 50 };

it('gives the corners of a box', () => {
  expect(outline(box)).toEqual([[10, 20], [50, 20], [50, 40], [10, 40]]);
});
it('gives points around an oval that touch every side and stay inside', () => {
  const p = outline({ ...box, shape: 'oval' }), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([10, 50, 20, 40]);
  expect(p.some(([x, y]) => x < 14 && y < 22)).toBe(false); // the corner stays open
});
it('uses the drawn line of a freehand area, and moves and stretches it with its box', () => {
  const free: HideBox = { ...box, shape: 'free', points: [[10, 20], [50, 30], [20, 40]] };
  expect(outline(free)).toEqual(free.points);
  expect(boundsOf(free.points!)).toEqual({ x: 10, y: 20, w: 40, h: 20 });
  expect(reshape(free, { x: 0, y: 0, w: 80, h: 10 }).points).toEqual([[0, 0], [80, 5], [20, 10]]);
});
