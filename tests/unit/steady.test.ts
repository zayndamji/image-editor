import { describe, expect, it } from 'vitest';
import { camera, measure, pyramid, steadied, type Grey, type Motion } from '../../src/lib/steady';

/** A made-up scene, seen through a camera that is moved, turned and zoomed. */
const scene = (x: number, y: number) => 128 + 40 * Math.sin(x * 23 + Math.sin(y * 9) * 2) + 35 * Math.sin(y * 31 + x * 7) + 25 * Math.sin((x + y) * 57) + (Math.sin(x * 11) * Math.sin(y * 13) > 0.6 ? 45 : 0);
function shot(m: Motion, extra?: (x: number, y: number) => number | null, w = 256, h = 144): Grey {
  const data = new Float32Array(w * h), c = Math.cos(m.angle) / m.scale, s = Math.sin(m.angle) / m.scale;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x - (w - 1) / 2) / w - m.x, v = (y - (h - 1) / 2) / w - m.y;
    data[y * w + x] = extra?.(x / w, y / h) ?? scene(c * u + s * v, -s * u + c * v);
  }
  return { w, h, data };
}
const near = (a: Motion | null, b: Motion) => {
  expect(a).not.toBeNull();
  expect(Math.hypot(a!.x - b.x, a!.y - b.y) * 1920).toBeLessThan(1); // under a pixel of a full HD picture
  expect(Math.abs(a!.angle - b.angle)).toBeLessThan(0.0006);
  expect(Math.abs(a!.scale - b.scale)).toBeLessThan(0.0012);
};

describe('measuring how the camera moved', () => {
  const from = pyramid(shot({ x: 0, y: 0, angle: 0, scale: 1 }));
  it('finds shifts, turns and zooms to a fraction of a pixel', () => {
    for (const m of [{ x: 0.012, y: -0.007, angle: 0.01, scale: 1.01 }, { x: -0.04, y: 0.02, angle: -0.02, scale: 1 }, { x: 0.0005, y: 0, angle: 0, scale: 1 }]) near(measure(from, pyramid(shot(m))), m);
  });
  it('is not misled by something that moves on its own', () => {
    const m = { x: 0.01, y: 0.005, angle: 0.004, scale: 1 }, ball = (at: number) => (x: number, y: number) => (Math.hypot(x - at, (y - 0.5) * 0.6) < 0.13 ? 230 : null);
    near(measure(pyramid(shot({ x: 0, y: 0, angle: 0, scale: 1 }, ball(0.3))), pyramid(shot(m, ball(0.42)))), m);
  });
  it('works on pictures with large flat areas, where only a few edges tell', () => {
    const blocks = (x: number, y: number) => { const u = Math.floor(x * 7 + 40), v = Math.floor(y * 6 + 40); return 60 + ((u * 7919 + v * 104729) % 17) * 8; };
    const flat = (m: Motion): Grey => { const g = shot(m); const c = Math.cos(m.angle), s = Math.sin(m.angle); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { let sum = 0; for (const [p, q] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) { const a = (x + p - (g.w - 1) / 2) / g.w - m.x, b = (y + q - (g.h - 1) / 2) / g.w - m.y; sum += blocks(c * a + s * b, -s * a + c * b); } g.data[y * g.w + x] = sum / 4; } return g; };
    const a = { x: 0.018, y: -0.012, angle: 0.01, scale: 1 }, b = { x: -0.017, y: 0.014, angle: -0.008, scale: 1 }, got = measure(pyramid(flat(a)), pyramid(flat(b)))!;
    expect(got).not.toBeNull();
    expect(Math.abs(got.angle + 0.018)).toBeLessThan(0.002);
    // The same point of the scene, in the middle of the first picture, has to land where the second shows it.
    const turn = b.angle - a.angle, x = b.x - (Math.cos(turn) * a.x - Math.sin(turn) * a.y), y = b.y - (Math.sin(turn) * a.x + Math.cos(turn) * a.y);
    expect(Math.hypot(got.x - x, got.y - y) * 1920).toBeLessThan(3);
  });
  it('sees a cut to another scene', () => {
    let seed = 7;
    const other: Grey = { w: 256, h: 144, data: Float32Array.from({ length: 256 * 144 }, (_, i) => (((seed = (seed * 16807) % 2147483647) & 255) + (i % 256)) / 2) };
    expect(measure(from, pyramid(other))).toBeNull();
  });
});

describe('smoothing the path', () => {
  const shaky = Array.from({ length: 200 }, (_, i): Motion => ({ x: 0.002 + 0.006 * Math.sin(i * 2.1), y: 0.005 * Math.cos(i * 1.7), angle: 0.003 * Math.sin(i * 1.3), scale: 1 })), path = camera(shaky);
  it('takes out the shaking and keeps a slow pan', () => {
    const { moves, zoom } = steadied(path, 30, 0.5, 0.15, 9 / 16), after = path.map((p, i) => p.at.x - moves[i].x);
    const jerk = (v: number[]) => v.slice(2).reduce((n, _, i) => n + Math.abs(v[i + 2] - 2 * v[i + 1] + v[i]), 0);
    expect(jerk(after)).toBeLessThan(jerk(path.map((p) => p.at.x)) * 0.05);
    expect(after.at(-1)! - after[0]).toBeGreaterThan(0.3); // it still pans
    expect(zoom).toBeLessThan(1.06);
  });
  it('never enlarges by more than allowed', () => {
    const wild = camera(Array.from({ length: 90 }, (_, i) => ({ x: i % 30 < 15 ? 0.02 : -0.02, y: 0, angle: 0, scale: 1 })));
    expect(steadied(wild, 30, 1, 0.1, 9 / 16).zoom).toBeLessThanOrEqual(1.1 + 1e-9);
  });
  it('does not smooth across a cut', () => {
    const cut = camera([...shaky.slice(0, 50), null, ...shaky.slice(0, 50)]);
    expect(cut[50].scene).toBe(1);
    expect(steadied(cut, 30, 0.5, 0.15, 9 / 16).moves.every((m) => Math.abs(m.x) < 0.03)).toBe(true);
  });
});
