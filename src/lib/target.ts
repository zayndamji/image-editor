export interface Fit<T> { value: number; result: T; fits: boolean }

/** The highest whole number from `min` to `max` whose result is at most `limit` bytes, by halving the range. */
export async function largestThatFits<T extends { size: number }>(
  encode: (value: number) => Promise<T>, limit: number, min: number, max: number,
): Promise<Fit<T>> {
  let best: Fit<T> | null = null, lo = min, hi = max;
  while (lo <= hi) {
    const value = (lo + hi) >> 1, result = await encode(value);
    if (result.size <= limit) { best = { value, result, fits: true }; lo = value + 1; } else hi = value - 1;
    if (!best && hi < lo) return { value, result, fits: false };
  }
  return best!;
}
