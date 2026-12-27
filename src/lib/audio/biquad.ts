/** A two-pole filter: the output depends on the last two inputs and outputs. `a0` is taken to be 1. */
export interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** Filters into `out`, which may be the input itself. */
export function filter(input: Float32Array, { b0, b1, b2, a1, a2 }: Biquad, out: Float32Array = new Float32Array(input.length)) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

export type Shape = 'lowshelf' | 'peak' | 'highshelf';
/** The usual filters for tone controls (from Robert Bristow-Johnson's "Audio EQ cookbook"). */
export function eqFilter(shape: Shape, rate: number, hz: number, db: number, q = 0.9): Biquad {
  const A = 10 ** (db / 40), w = (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate, cos = Math.cos(w), sin = Math.sin(w);
  if (shape === 'peak') {
    const alpha = sin / (2 * q), a0 = 1 + alpha / A;
    return { b0: (1 + alpha * A) / a0, b1: (-2 * cos) / a0, b2: (1 - alpha * A) / a0, a1: (-2 * cos) / a0, a2: (1 - alpha / A) / a0 };
  }
  const alpha = (sin / 2) * Math.SQRT2, side = shape === 'lowshelf' ? 1 : -1, root = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 + side * (A - 1) * cos + root;
  return {
    b0: (A * (A + 1 - side * (A - 1) * cos + root)) / a0,
    b1: (side * 2 * A * (A - 1 - side * (A + 1) * cos)) / a0,
    b2: (A * (A + 1 - side * (A - 1) * cos - root)) / a0,
    a1: (side * -2 * (A - 1 + side * (A + 1) * cos)) / a0,
    a2: (A + 1 + side * (A - 1) * cos - root) / a0,
  };
}
