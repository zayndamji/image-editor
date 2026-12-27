import { describe, expect, it } from 'vitest';
import { layoutText } from '../../src/lib/textlayout';

const measure = (s: string) => Array.from(s).length * 10;
const base = { size: 20, spacing: 0, lineHeight: 1.2, align: 'center' as const, curve: 0 };

describe('text layout', () => {
  it('keeps each line whole and centred by default', () => {
    const r = layoutText('ab\nabcd', base, measure);
    expect(r.glyphs.map((g) => [g.s, g.x, g.y, g.angle])).toEqual([['ab', 0, -12, 0], ['abcd', 0, 12, 0]]);
    expect([r.w, r.h]).toEqual([40, 48]);
  });
  it('lines up to the left or right of the widest line', () => {
    expect(layoutText('ab\nabcd', { ...base, align: 'left' }, measure).glyphs[0].x).toBe(-10);
    expect(layoutText('ab\nabcd', { ...base, align: 'right' }, measure).glyphs[0].x).toBe(10);
  });
  it('places letters one by one when spaced, and keeps an emoji whole', () => {
    const r = layoutText('a😀c', { ...base, spacing: 5 }, measure);
    expect(r.glyphs.map((g) => [g.s, g.x])).toEqual([['a', -15], ['😀', 0], ['c', 15]]);
    expect(r.w).toBe(40);
  });
  it('bends a line into an arch, turning each letter', () => {
    const up = layoutText('abcde', { ...base, curve: 40 }, measure).glyphs;
    expect(up[0].y).toBeGreaterThan(up[2].y); // the ends hang lower
    expect(up[0].angle).toBeLessThan(0);
    expect(up[4].angle).toBeCloseTo(-up[0].angle);
    expect(up[0].x).toBeCloseTo(-up[4].x);
    const down = layoutText('abcde', { ...base, curve: -40 }, measure).glyphs;
    expect(down[0].y).toBeLessThan(down[2].y);
    expect(down[0].angle).toBeGreaterThan(0);
  });
  it('spaces the letters of an inner line as widely as those of an outer one', () => {
    const [a, b, c, d] = layoutText('abcdefghij\nabcdefghij', { ...base, spacing: 1, curve: 40 }, measure).glyphs.filter((_, i) => i % 10 < 2);
    expect(Math.hypot(d.x - c.x, d.y - c.y)).toBeCloseTo(Math.hypot(b.x - a.x, b.y - a.y), 0);
  });
  it('keeps the middle of a bent block at the middle', () => {
    const r = layoutText('abcdefgh', { ...base, curve: 80 }, measure), ys = r.glyphs.map((g) => g.y);
    expect(Math.min(...ys) + Math.max(...ys)).toBeLessThan(6);
    expect(r.h).toBeGreaterThan(24);
  });
});
