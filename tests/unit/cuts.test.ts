import { expect, it } from 'vitest';
import { edges, type Pieces } from '../../src/lib/cuts';

const p: Pieces = { by: 'grid', columns: 3, rows: 2, width: 100, height: 100, across: '', down: '' };

it('cuts into equal parts that meet', () => {
  expect(edges(p, 100, 100)).toEqual({ x: [0, 33, 67, 100], y: [0, 50, 100] });
});
it('cuts pieces of a size, the last one smaller', () => {
  expect(edges({ ...p, by: 'size', width: 100, height: 300 }, 250, 250)).toEqual({ x: [0, 100, 200, 250], y: [0, 250] });
});
it('cuts where asked, ignoring what is outside or repeated', () => {
  expect(edges({ ...p, by: 'cuts', across: '80, 20;80 500 x -3', down: '' }, 100, 50)).toEqual({ x: [0, 20, 80, 100], y: [0, 50] });
});
it('never makes more than 400 pieces', () => {
  const e = edges({ ...p, by: 'size', width: 1, height: 1 }, 5000, 5000);
  expect((e.x.length - 1) * (e.y.length - 1)).toBeLessThanOrEqual(400);
});
