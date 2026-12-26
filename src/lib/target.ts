export interface Fit<T> { value: number; result: T; fits: boolean }

/**
 * Close to the highest whole number from `min` to `max` whose result is at most `limit` bytes. Each try is
 * slow, so the sizes seen so far predict the next one, and it stops within 2% of the limit. With
 * `smallestFirst`, it gives up at once when even `min` is too large.
 */
export async function largestThatFits<T extends { size: number }>(
  encode: (value: number) => Promise<T>, limit: number, min: number, max: number, smallestFirst = false,
): Promise<Fit<T>> {
  let below: Fit<T> | null = null, above: Fit<T> | null = null;
  let value = smallestFirst ? min : (min + max) >> 1;
  for (let tries = 1; ; tries++) {
    const result = await encode(value), fits = result.size <= limit;
    if (fits) below = { value, result, fits }; else above = { value, result, fits };
    const lo = (below?.value ?? min - 1) + 1, hi = (above?.value ?? max + 1) - 1;
    if (lo > hi || (fits && result.size > limit * 0.98)) return (below ?? above)!;
    if (below && above && tries >= 4 && below.result.size > limit * 0.94) return below;
    // File sizes grow roughly like a power of e, so draw a straight line through their logarithms.
    const slope = below && above ? Math.log(above.result.size / below.result.size) / (above.value - below.value) : 2.5 / (max - min);
    const guess = value + Math.log(limit / result.size) / Math.max(slope, 1e-6);
    value = tries > 6 ? (lo + hi) >> 1 : Math.min(hi, Math.max(lo, Math.floor(guess)));
  }
}
