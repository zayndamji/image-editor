/** Comparing two pictures of the same size, such as two pages. */
export interface PictureDiff { data: Uint8ClampedArray<ArrayBuffer>; /** How many pixels clearly differ. */ count: number }

/**
 * Shows what only the first has in red and what only the second has in green, over a pale copy of what they share. Both
 * are RGBA. `tolerance` is how far apart in brightness or color, from 0 to 255, two pixels may be and still count as same.
 */
export function pictureDiff(a: Uint8ClampedArray, b: Uint8ClampedArray, tolerance = 40): PictureDiff {
  const data = new Uint8ClampedArray(a.length);
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    const light = (p: Uint8ClampedArray) => 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2], x = light(a), y = light(b);
    if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > tolerance) {
      count++;
      // The darker one has something here. A change of color alone counts as new.
      const first = x < y - 8, weak = 255 - Math.min(255, Math.max(90, Math.abs(x - y) * 1.6));
      if (first) data.set([215, weak * 0.85, weak * 0.85, 255], i); else data.set([weak * 0.7, 150 + weak * 0.25, weak * 0.7, 255], i);
    } else { const pale = 175 + ((x + y) / 2) * (80 / 255); data.set([pale, pale, pale, 255], i); }
  }
  return { data, count };
}
