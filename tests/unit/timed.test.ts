import { expect, it } from 'vitest';
import { defaultDoc, repaints, showsAt } from '../../src/lib/doc';
import { noClip } from '../../src/lib/video';

it('shows something always, or only between two times', () => {
  expect(showsAt({}, 5)).toBe(true);
  expect(showsAt({ from: 1, to: 2 }, null)).toBe(true); // a photo has no time
  expect([0.9, 1, 1.9, 2].map((t) => showsAt({ from: 1, to: 2 }, t))).toEqual([false, true, true, false]);
  expect(showsAt({ from: 1 }, 99)).toBe(true);
});
it('knows which edits change the picture of a video', () => {
  expect(repaints(defaultDoc)).toBe(false);
  expect(repaints({ ...defaultDoc, clip: { ...noClip, start: 1, mute: true } })).toBe(false);
  expect(repaints({ ...defaultDoc, resize: { mode: 'width', value: 5 } })).toBe(true);
  expect(repaints({ ...defaultDoc, hide: [{ id: 1, x: 0, y: 0, w: 1, h: 1, style: 'solid', color: '#000000', strength: 50 }] })).toBe(true);
});
