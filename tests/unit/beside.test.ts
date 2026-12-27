import { expect, test } from 'vitest';
import { beside } from '../../src/lib/places';
import { isScreen } from '../../src/lib/effects';

test('finds a free place beside what is already there', () => {
  expect(beside([], 0.5, 0.5)).toEqual({ x: 0.5, y: 0.5 });
  const second = beside([{ x: 0.5, y: 0.5 }], 0.5, 0.5);
  expect(second.x).toBeCloseTo(0.58);
  expect(second.y).toBeCloseTo(0.58);
  const third = beside([{ x: 0.5, y: 0.5 }, second], 0.5, 0.5);
  expect(third.x).toBeCloseTo(0.66);
  const low = beside([{ x: 0.5, y: 0.9 }], 0.5, 0.9);
  expect(low.y).toBeLessThan(0.9);
});

test('knows a green or blue screen from other colors', () => {
  for (const c of ['#00b140', '#3a9d4a', '#1f4fd0', '#206020']) expect(isScreen(c), c).toBe(true);
  for (const c of ['#ffffff', '#c81e1e', '#808080', '#d9a080', '#101010', '#87a0b0']) expect(isScreen(c), c).toBe(false);
});
