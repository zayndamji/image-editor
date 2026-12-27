import type { Rect } from './geometry';

/**
 * The box around everything that is not empty, where empty means clear or close to the color of the top left pixel.
 * Null when there is nothing to trim away, or nothing would be left.
 */
export function contentBounds(d: Uint8ClampedArray, w: number, h: number, tolerance = 16): Rect | null {
  const bg = [d[0], d[1], d[2], d[3]];
  const empty = (i: number) => d[i + 3] < 8 || (bg[3] >= 8 && Math.abs(d[i] - bg[0]) <= tolerance && Math.abs(d[i + 1] - bg[1]) <= tolerance && Math.abs(d[i + 2] - bg[2]) <= tolerance);
  let left = w, right = -1, top = h, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (empty((y * w + x) * 4)) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    bottom = y;
  }
  if (right < 0 || (left === 0 && top === 0 && right === w - 1 && bottom === h - 1)) return null;
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}
