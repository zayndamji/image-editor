import { expect, it } from 'vitest';
import { pickSource, retouch, strokeMask, type Stroke } from '../../src/lib/retouch';

const W = 60, H = 40;
function make(value: (x: number, y: number) => number) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = value(x, y); d.set([v, v, v, 255], (y * W + x) * 4); }
  return d;
}
const at = (d: Uint8ClampedArray, x: number, y: number, c = 0) => d[(y * W + x) * 4 + c];
const stroke = (kind: Stroke['kind'], change: Partial<Stroke> = {}): Stroke => ({ id: 1, kind, points: [[20, 20]], size: 10, hard: 100, strength: 100, dx: 0, dy: 0, ...change });
const go = (d: Uint8ClampedArray, s: Stroke) => { retouch(d, W, H, [s]); return d; };

it('covers a line with round ends, soft when asked', () => {
  const hard = strokeMask([[10, 10], [30, 10]], 4, 1, 0, 0, W, H);
  expect([hard[10 * W + 20], hard[10 * W + 8], hard[16 * W + 20]]).toEqual([255, 255, 0]);
  const soft = strokeMask([[10, 10]], 8, 0, 0, 0, W, H);
  expect(soft[10 * W + 10]).toBeGreaterThan(245);
  expect(soft[10 * W + 14]).toBeGreaterThan(60);
  expect(soft[10 * W + 14]).toBeLessThan(200);
});
it('clones from the offset, reading the picture as it was before the stroke', () => {
  const d = go(make((x) => (x < 30 ? 10 : 200)), stroke('clone', { dx: 20 }));
  expect([at(d, 20, 20), at(d, 10, 20), at(d, 40, 20)]).toEqual([200, 10, 200]);
  const same = go(make((x) => x * 4), stroke('clone', { points: [[20, 20], [30, 20]], dx: -5 }));
  expect(at(same, 30, 20)).toBe(100);
});
it('lightens and darkens without moving black or white', () => {
  const base = () => make((x) => (x < 18 ? 0 : x > 22 ? 255 : 100));
  const light = go(base(), stroke('dodge', { strength: 50 })), dark = go(base(), stroke('burn', { strength: 50 }));
  expect(at(light, 20, 20)).toBeGreaterThan(120);
  expect(at(dark, 20, 20)).toBeLessThan(80);
  expect([at(light, 16, 20), at(light, 24, 20), at(dark, 16, 20), at(dark, 24, 20)]).toEqual([0, 255, 0, 255]);
});
it('erases to clear', () => {
  const d = go(make(() => 90), stroke('erase', { strength: 60 }));
  expect([at(d, 20, 20, 3), at(d, 40, 20, 3)]).toEqual([102, 255]);
});
it('heals a spot with texture from elsewhere, matched to what is around it', () => {
  // Grain on a brightness that rises to the right, with a black blemish.
  const grain = (x: number, y: number) => ((x + y) % 2 ? 6 : -6);
  const d = make((x, y) => (Math.hypot(x - 20, y - 20) <= 3 ? 0 : 60 + x * 2 + grain(x, y)));
  go(d, stroke('heal', { dx: 20, size: 22 }));
  for (const x of [18, 20, 22]) expect(Math.abs(at(d, x, 20) - (60 + x * 2 + grain(x, 20)))).toBeLessThan(10);
  expect(Math.abs(at(d, 20, 20) - at(d, 21, 20))).toBeGreaterThan(6); // the grain is there, not a smear
});
it('picks a source to heal from that matches the surroundings', () => {
  // Left of x = 30 is dark, right is bright; a spot near the split should take from the dark side.
  const d = make((x, y) => (Math.hypot(x - 24, y - 20) <= 2 ? 255 : x < 30 ? 40 : 220));
  const { dx } = pickSource(d, W, H, [[24, 20]], 4);
  expect(dx).toBeLessThan(0);
});
it('keeps strokes inside the picture', () => {
  const d = go(make(() => 50), stroke('clone', { points: [[0, 0], [59, 39]], dx: -30, dy: -30 }));
  expect(at(d, 0, 0)).toBe(50);
});
it('prefers a source with the same amount of texture as the surroundings', () => {
  // Grain everywhere except a flat strip of about the same brightness, which is nearer to the average.
  let seed = 3;
  const d = make((x) => { seed = (seed * 1103515245 + 12345) % 2147483648; return x >= 36 ? 100 : 100 + ((seed >> 16) % 61) - 30; });
  const { dx } = pickSource(d, W, H, [[24, 20]], 4);
  expect(24 + dx).toBeLessThan(33);
});
