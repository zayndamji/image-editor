import { expect, it } from 'vitest';
import { mapping, noDistort, perspectiveRect, warpPixels, type Corners } from '../../src/lib/warp';

const near = (a: number[], b: number[], by = 0.01) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(by));
const quad: Corners = [[20, 10], [80, 30], [90, 90], [10, 70]];

it('maps the corners of the straightened rectangle back onto the chosen ones', () => {
  const r = perspectiveRect(quad, 100, 100), map = mapping(quad, noDistort, 100, 100);
  near(map(r.x, r.y), quad[0]);
  near(map(r.x + r.w, r.y), quad[1]);
  near(map(r.x + r.w, r.y + r.h), quad[2]);
  near(map(r.x, r.y + r.h), quad[3]);
});
it('gives the rectangle the natural size of the corners, inside the picture', () => {
  const r = perspectiveRect([[10, 10], [70, 10], [70, 50], [10, 50]], 100, 100);
  expect(r).toEqual({ x: 10, y: 10, w: 60, h: 40 });
  const big = perspectiveRect([[0, 0], [100, 0], [130, 100], [-30, 100]], 100, 100);
  expect(big.w).toBeLessThanOrEqual(100);
  expect(big.h).toBeLessThanOrEqual(100);
});
it('leaves every point where it is without any change', () => {
  near(mapping(null, noDistort, 100, 60)(13, 47), [13, 47]);
});
it('skews, swirls, waves and bends as asked, keeping the center', () => {
  const at = (change: Partial<typeof noDistort>) => mapping(null, { ...noDistort, ...change }, 200, 100);
  near(at({ swirl: 100 })(100, 50), [100, 50]);
  near(at({ lens: 80 })(100, 50), [100, 50]);
  expect(at({ skewX: 50 })(100, 90)[0]).toBeLessThan(95);
  expect(at({ skewY: 50 })(150, 50)[1]).toBeLessThan(45);
  expect(Math.hypot(at({ swirl: 100 })(130, 50)[0] - 130, at({ swirl: 100 })(130, 50)[1] - 50)).toBeGreaterThan(10);
  near(at({ swirl: 100 })(5, 5), [5, 5]);
  expect(at({ wave: 100, length: 20 })(100, 25)[0]).not.toBeCloseTo(100, 0);
  expect(at({ lens: 100 })(130, 50)[0]).toBeLessThan(128); // the middle is magnified
  expect(at({ lens: -100 })(130, 50)[0]).toBeGreaterThan(131);
});
it('never looks outside the picture when bending or waving', () => {
  for (const change of [{ lens: -100 }, { lens: 100 }, { wave: 100, length: 30 }, { swirl: -100 }]) {
    const map = mapping(null, { ...noDistort, ...change }, 160, 90);
    for (let x = 0; x <= 160; x += 8) for (let y = 0; y <= 90; y += 5) {
      const [u, v] = map(x, y);
      expect(u).toBeGreaterThanOrEqual(-0.01); expect(u).toBeLessThanOrEqual(160.01);
      expect(v).toBeGreaterThanOrEqual(-0.01); expect(v).toBeLessThanOrEqual(90.01);
    }
  }
});
it('moves pixels, leaving clear what comes from outside', () => {
  const w = 16, src = new Uint8ClampedArray(w * w * 4);
  for (let i = 0; i < w * w; i++) src.set([(i % w) * 16, 0, 0, 255], i * 4);
  const out = warpPixels(src, w, w, (x, y) => [x + 4, y]);
  expect([out[0], out[3]]).toEqual([64, 255]);
  expect(out[(8 * w + 15) * 4 + 3]).toBe(0);
  expect([...warpPixels(src, w, w, (x, y) => [x, y])]).toEqual([...src]);
});
