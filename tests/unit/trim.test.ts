import { expect, it } from 'vitest';
import { contentBounds } from '../../src/lib/trim';

const make = (w: number, h: number, bg: number[], box: [number, number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inside = x >= box[0] && x < box[0] + box[2] && y >= box[1] && y < box[1] + box[3];
    d.set(inside ? [10, 200, 30, 255] : bg, (y * w + x) * 4);
  }
  return d;
};

it('finds what is not the color of the corner', () => {
  expect(contentBounds(make(20, 10, [255, 255, 255, 255], [3, 2, 5, 4]), 20, 10)).toEqual({ x: 3, y: 2, w: 5, h: 4 });
});
it('treats clear pixels as empty, whatever their color', () => {
  expect(contentBounds(make(8, 8, [90, 0, 0, 0], [1, 1, 2, 6]), 8, 8)).toEqual({ x: 1, y: 1, w: 2, h: 6 });
});
it('allows for slight noise, and gives nothing for a blank or a full picture', () => {
  const noisy = make(8, 8, [250, 250, 250, 255], [2, 2, 2, 2]);
  noisy.set([242, 255, 251, 255], 0 * 4);
  noisy.set([244, 250, 250, 255], 63 * 4);
  expect(contentBounds(noisy, 8, 8)).toEqual({ x: 2, y: 2, w: 2, h: 2 });
  expect(contentBounds(make(4, 4, [0, 0, 0, 255], [0, 0, 0, 0]), 4, 4)).toBeNull();
  expect(contentBounds(make(4, 4, [0, 0, 0, 255], [0, 0, 4, 4]), 4, 4)).toBeNull();
});
