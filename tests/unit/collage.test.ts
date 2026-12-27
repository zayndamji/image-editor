import { describe, expect, it } from 'vitest';
import { angleTo, box, canvasSize, move, resizeTo, template, templates, type Piece } from '../../src/lib/collage';

const pictures = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, w: 400, h: 300 }));
const area = (p: Piece) => p.w * p.h;
const overlap = (a: Piece, b: Piece) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));

describe('templates', () => {
  it('fill the canvas with no overlap, for any number of pictures', () => {
    for (const { id } of templates.filter((t) => t.id !== 'scattered')) for (const n of [1, 2, 3, 5, 7, 12]) for (const aspect of [1, 16 / 9, 9 / 16]) {
      const made = template(id, pictures(n), aspect);
      expect(made.map((p) => p.id)).toEqual(pictures(n).map((p) => p.id));
      expect(made.reduce((sum, p) => sum + area(p), 0)).toBeCloseTo(1, 6);
      for (const [i, a] of made.entries()) for (const b of made.slice(i + 1)) expect(overlap(a, b)).toBeCloseTo(0, 6);
      for (const p of made) expect(p.angle).toBe(0);
    }
  });
  it('gives the first picture the most room in "one large"', () => {
    const [first, ...others] = template('big', pictures(4), 1);
    for (const p of others) expect(area(first)).toBeGreaterThan(area(p) * 2);
  });
  it('tilts scattered pictures and keeps their middles on the canvas', () => {
    const made = template('scattered', pictures(5), 1.5);
    expect(made.some((p) => p.angle !== 0)).toBe(true);
    for (const p of made) { expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(1); expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(1); }
  });
  it('is empty without pictures', () => expect(template('grid', [], 1)).toEqual([]));
});

describe('boxes on the canvas', () => {
  it('leaves the gap between pictures and around them', () => {
    const [a, b] = template('row', pictures(2), 2).map((p) => box(p, 1000, 500, 20));
    expect(a.x - a.w / 2).toBeCloseTo(20);
    expect(b.x - b.w / 2 - (a.x + a.w / 2)).toBeCloseTo(20);
    expect(1000 - (b.x + b.w / 2)).toBeCloseTo(20);
    expect(a.y - a.h / 2).toBeCloseTo(20);
    expect(500 - (a.y + a.h / 2)).toBeCloseTo(20);
  });
  it('moves by canvas pixels and stays reachable', () => {
    const p = { id: 'a', x: 0.5, y: 0.5, w: 0.5, h: 0.5, angle: 0 };
    expect(move(p, 98, -48, 1000, 500, 20)).toMatchObject({ x: 0.6, y: 0.4 });
    expect(move(p, 1e6, 1e6, 1000, 500, 20)).toMatchObject({ x: 1, y: 1 });
  });
  it('resizes around the middle, also when turned', () => {
    const p = { id: 'a', x: 0.5, y: 0.5, w: 0.5, h: 0.5, angle: 0 };
    const flat = box(resizeTo(p, 200, 100, 1000, 500, 20), 1000, 500, 20);
    expect([flat.w, flat.h]).toEqual([400, 200]);
    const turned = box(resizeTo({ ...p, angle: 90 }, -100, 200, 1000, 500, 20), 1000, 500, 20);
    expect(turned.w).toBeCloseTo(400); expect(turned.h).toBeCloseTo(200);
    expect(resizeTo(p, 0, 0, 1000, 500, 0).w).toBeGreaterThan(0);
  });
  it('turns toward the pointer and settles on right angles', () => {
    expect(angleTo(0, -100)).toBe(0);
    expect(angleTo(100, 0)).toBe(90);
    expect(angleTo(3, -100)).toBe(0);
    expect(angleTo(50, -50)).toBe(45);
  });
  it('sizes the canvas by its longest side', () => {
    expect(canvasSize('16:9', 1600)).toEqual({ w: 1600, h: 900 });
    expect(canvasSize('4:5', 1000)).toEqual({ w: 800, h: 1000 });
  });
});
