import { expect, test } from 'vitest';
import { pictureDiff } from '../../src/lib/picture-diff';

const row = (...pixels: number[][]) => Uint8ClampedArray.from(pixels.flatMap((p) => [...p, 255]));
const white = [255, 255, 255], black = [0, 0, 0];

test('marks what only one of two pictures has, and nothing where they are nearly the same', () => {
  const { data, count } = pictureDiff(row(white, black, white, black, [200, 0, 0]), row([250, 252, 250], white, black, black, [0, 0, 200]));
  const at = (i: number) => [...data.subarray(i * 4, i * 4 + 3)];
  expect(count).toBe(3);
  expect(at(0)[0]).toBe(at(0)[1]); // the same, and gray
  expect(at(1)[0]).toBeGreaterThan(at(1)[1] + 80); // red: only the first has it
  expect(at(2)[1]).toBeGreaterThan(at(2)[0] + 80); // green: only the second has it
  expect(at(3)[0]).toBe(at(3)[1]);
  expect(at(4)[0]).not.toBe(at(4)[1]);
});
