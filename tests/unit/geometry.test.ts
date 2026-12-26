import { describe, expect, it } from 'vitest';
import {
  apply, effectiveCrop, fitRatio, flip, isInside, limitCrop, matrix, noEdits, orientedSize, resizedSize,
  roundCrop, setAngle, turnRight, turnLeft, type Edits,
} from '../../src/lib/geometry';

const W = 400, H = 300;

describe('orientation', () => {
  it('swaps the size on a quarter turn', () => {
    expect(orientedSize(W, H, 1)).toEqual({ w: H, h: W });
    expect(orientedSize(W, H, 2)).toEqual({ w: W, h: H });
  });

  it('returns to the start after four turns, with a crop, a flip and an angle', () => {
    let e: Edits = { ...noEdits, flipH: true, angle: 5, crop: { x: 60, y: 50, w: 100, h: 80 } };
    const start = e;
    for (let i = 0; i < 4; i++) e = turnRight(e, W, H);
    expect(e).toEqual(start);
    expect(turnLeft(turnRight(e, W, H), W, H)).toEqual(start);
  });

  it('keeps the same source pixels inside the crop when turning and flipping', () => {
    // The source point at the crop's centre must stay at the output's centre.
    const e: Edits = { ...noEdits, crop: { x: 10, y: 20, w: 100, h: 60 } };
    const point = { x: 60, y: 50 };
    for (const change of [turnRight, turnLeft, (a: Edits) => flip(a, 'h', W, H), (a: Edits) => flip(a, 'v', W, H)]) {
      const next = change(e, W, H);
      const crop = effectiveCrop(next, W, H);
      const at = apply(matrix(next, W, H), point.x, point.y);
      expect(at.x).toBeCloseTo(crop.w / 2);
      expect(at.y).toBeCloseTo(crop.h / 2);
    }
  });

  it('turns clockwise: the top left corner goes to the top right', () => {
    const at = apply(matrix(turnRight(noEdits, W, H), W, H), 0, 0);
    expect(at).toEqual({ x: H, y: 0 });
  });

  it('uses whole numbers when there is no angle, so pixels are copied exactly', () => {
    for (const [w, h] of [[401, 300], [400, 301], [401, 301]]) {
      const m = matrix(turnRight(noEdits, w, h), w, h);
      expect(m.every(Number.isInteger)).toBe(true);
    }
  });
});

describe('crop limits', () => {
  it('never leaves the image', () => {
    const start = { x: 0, y: 0, w: 100, h: 100 };
    const moved = limitCrop(start, { x: -50, y: 40, w: 100, h: 100 }, W, H, 0, true);
    expect(moved.x).toBeCloseTo(0);
    expect(moved.y).toBeCloseTo(40);
  });

  it('fits a crop inside a straightened image', () => {
    const e = setAngle(noEdits, noEdits, 10, W, H);
    const crop = effectiveCrop(e, W, H);
    expect(isInside(crop, W, H, 10)).toBe(true);
    expect(crop.w).toBeGreaterThan(W * 0.6);
    expect(crop.w / crop.h).toBeCloseTo(W / H);
  });

  it('gives the crop back when the angle returns to zero in one drag', () => {
    const base = { ...noEdits, crop: { x: 0, y: 0, w: 400, h: 200 } };
    const tilted = setAngle(base, base, 20, W, H);
    expect(tilted.crop!.w).toBeLessThan(400);
    expect(setAngle(tilted, base, 0, W, H).crop).toEqual(base.crop);
  });

  it('fits the largest box of a ratio', () => {
    expect(fitRatio(1, W, H, 0)).toEqual({ x: 50, y: 0, w: 300, h: 300 });
    expect(fitRatio(2, W, H, 0)).toEqual({ x: 0, y: 50, w: 400, h: 200 });
  });

  it('rounds to whole pixels without growing', () => {
    expect(roundCrop({ x: 1.2, y: 0, w: 10, h: 10.9999999 })).toEqual({ x: 1, y: 0, w: 10, h: 11 });
    expect(roundCrop({ x: 1.2, y: 1.2, w: 0.1, h: 0.1 })).toMatchObject({ w: 1, h: 1 });
  });
});

it('keeps a square crop square when it starts on half a pixel', () => {
  for (const [w, h] of [[1280, 901], [1280, 805], [901, 1280]]) {
    const c = roundCrop(fitRatio(1, w, h, 0));
    expect(c.w).toBe(c.h);
    expect(c.w).toBe(Math.min(w, h));
    expect(isInside(c, w, h, 0)).toBe(true);
  }
  const tilted = roundCrop(fitRatio(1, 1280, 901, 7), true);
  expect(tilted.w).toBe(tilted.h);
  expect(isInside(tilted, 1280, 901, 7)).toBe(true);
});

describe('resize', () => {
  it('keeps the shape and does not enlarge to a longest side', () => {
    expect(resizedSize(4000, 3000, { mode: 'longest', value: 2000 })).toEqual({ w: 2000, h: 1500 });
    expect(resizedSize(800, 600, { mode: 'longest', value: 2000 })).toEqual({ w: 800, h: 600 });
    expect(resizedSize(800, 600, { mode: 'percent', value: 50 })).toEqual({ w: 400, h: 300 });
    expect(resizedSize(800, 600, { mode: 'width', value: 100 })).toEqual({ w: 100, h: 75 });
    expect(resizedSize(800, 1, { mode: 'percent', value: 1 })).toEqual({ w: 8, h: 1 });
  });
  it('ignores an empty value', () => {
    expect(resizedSize(800, 600, { mode: 'width', value: 0 })).toEqual({ w: 800, h: 600 });
  });
});
