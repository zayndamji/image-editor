import { expect, it } from 'vitest';
import { frameTimes, sheet } from '../../src/lib/moments';
import { noClip } from '../../src/lib/video';

it('takes frames every so often, or evenly, from what is kept', () => {
  expect(frameTimes(noClip, 4, { every: 1 })).toEqual([0, 1, 2, 3]);
  expect(frameTimes(noClip, 4, { count: 4 })).toEqual([0.5, 1.5, 2.5, 3.5]);
  const parts = [{ from: 0, to: 2, keep: true }, { from: 2, to: 6, keep: false }, { from: 6, to: 8, keep: true }];
  expect(frameTimes({ ...noClip, parts }, 8, { every: 1 })).toEqual([0, 1, 6, 7]);
  expect(frameTimes({ ...noClip, start: 3 }, 4, { every: 10 })).toEqual([3]);
});
it('lays out a contact sheet', () => {
  const s = sheet(5, 3, 2, 1000, 20);
  expect(s.cells).toHaveLength(5);
  expect(s.cells[3].x).toBe(s.cells[0].x);
  expect(s.cells[3].y).toBe(s.cells[0].y + s.h + 20 + 10);
  expect(s.cells[2].x + s.w).toBeLessThanOrEqual(1000);
  expect(s.height).toBe(10 + 2 * (s.h + 30));
  expect(sheet(1, 4, 2, 1000, 0).w).toBe(980);
});
