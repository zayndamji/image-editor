import { describe, expect, it } from 'vitest';
import { adjust, blur, curveTable, curves, look, noise, pixelate, removeColor, sharpen, tone, toneTable } from '../../src/lib/effects';
import { defaultDoc } from '../../src/lib/doc';

const px = (...c: number[]) => new Uint8ClampedArray(c);
const zero = defaultDoc.adjust;

describe('adjust', () => {
  it('changes nothing at zero', () => {
    const d = px(10, 120, 250, 255, 1, 2, 3, 4);
    adjust(d, zero);
    expect([...d]).toEqual([10, 120, 250, 255, 1, 2, 3, 4]);
  });
  it('brightens, and removes all colour at the lowest saturation', () => {
    const d = px(100, 100, 100, 255);
    adjust(d, { ...zero, brightness: 50 });
    expect(d[0]).toBeGreaterThan(120);
    const c = px(200, 50, 20, 255);
    adjust(c, { ...zero, saturation: -100 });
    expect(Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])).toBeLessThanOrEqual(1);
  });
  it('turns red towards green with a 120 degree hue shift', () => {
    const d = px(200, 0, 0, 255);
    adjust(d, { ...zero, hue: 120 });
    expect(d[1]).toBeGreaterThan(d[0]);
  });
});

describe('highlights and shadows', () => {
  it('change nothing at zero, and leave black and white alone', () => {
    const d = px(10, 120, 250, 255);
    tone(d, 0, 0);
    expect([...d]).toEqual([10, 120, 250, 255]);
    const ends = px(0, 0, 0, 255, 255, 255, 255, 255);
    tone(ends, -100, 100);
    expect([...ends]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });
  it('lift the dark parts and calm the bright ones, each without much effect on the other', () => {
    const d = px(50, 50, 50, 255, 220, 220, 220, 255);
    tone(d, 0, 100);
    expect(d[0]).toBeGreaterThan(75);
    expect(d[4]).toBeLessThan(228);
    const e = px(50, 50, 50, 255, 220, 220, 220, 255);
    tone(e, -100, 0);
    expect(e[0]).toBeGreaterThan(44);
    expect(e[4]).toBeLessThan(200);
  });
  it('never swap the order of light and dark, at any setting', () => {
    for (let h = -100; h <= 100; h += 25) for (let s = -100; s <= 100; s += 25) toneTable(h, s).forEach((v, i, t) => { if (i) expect(v).toBeGreaterThanOrEqual(t[i - 1] - 1e-6); });
  });
  it('keep the hue', () => {
    const d = px(60, 30, 15, 255);
    tone(d, 0, 60);
    expect(d[0] / d[1]).toBeCloseTo(2, 1);
    expect(d[1] / d[2]).toBeCloseTo(2, 0);
    const red = px(221, 0, 0, 255);
    tone(red, 0, 100);
    expect(red[0]).toBeLessThan(230); // a strong colour is not a shadow
  });
});

describe('curves', () => {
  it('pass through their points, smoothly and without overshooting', () => {
    const t = curveTable([[0, 0], [64, 40], [192, 220], [255, 255]]);
    expect([t[0], t[64], t[192], t[255]]).toEqual([0, 40, 220, 255]);
    t.forEach((v, i) => { if (i) expect(v).toBeGreaterThanOrEqual(t[i - 1]); });
    expect([...curveTable([[0, 0], [255, 255]])]).toEqual(Array.from({ length: 256 }, (_, i) => i));
    expect(curveTable([[50, 0], [200, 255]])[10]).toBe(0); // flat outside the end points
  });
  it('change one color or all of them', () => {
    const up: [number, number][] = [[0, 0], [100, 150], [255, 255]], d = px(100, 100, 100, 255);
    curves(d, { ...defaultDoc.curves, red: up });
    expect([...d]).toEqual([150, 100, 100, 255]);
    curves(d, { ...defaultDoc.curves, all: up });
    expect([d[1], d[2]]).toEqual([150, 150]);
  });
});

describe('look', () => {
  it('inverts, and splits black from white', () => {
    const d = px(10, 20, 30, 40);
    look(d, 1, 1, 'invert', 50);
    expect([...d]).toEqual([245, 235, 225, 40]);
    const b = px(100, 100, 100, 255, 200, 200, 200, 255);
    look(b, 2, 1, 'threshold', 50);
    expect([b[0], b[4]]).toEqual([0, 255]);
  });
  it('dithers to black and white only, keeping the average', () => {
    const d = new Uint8ClampedArray(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : 90));
    look(d, 64, 64, 'dither', 50);
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) { expect(d[i] === 0 || d[i] === 255).toBe(true); sum += d[i]; }
    expect(sum / 4096).toBeGreaterThan(80);
    expect(sum / 4096).toBeLessThan(100);
  });
});

describe('detail', () => {
  const edge = () => new Uint8ClampedArray(20 * 20 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 20 < 10 ? 50 : 200));
  it('blur softens an edge and keeps flat areas', () => {
    const d = blur(edge(), 20, 20, 2);
    expect(d[(10 * 20 + 9) * 4]).toBeGreaterThan(70);
    expect(d[(10 * 20) * 4]).toBe(50);
  });
  it('sharpen strengthens an edge', () => {
    const d = sharpen(edge(), 20, 20, 1, 1);
    expect(d[(10 * 20 + 9) * 4]).toBeLessThan(50);
    expect(d[(10 * 20 + 10) * 4]).toBeGreaterThan(200);
  });
  it('pixelate makes flat blocks of the average', () => {
    const d = px(0, 0, 0, 255, 100, 100, 100, 255, 7, 7, 7, 255);
    pixelate(d, 3, 1, 2);
    expect([d[0], d[4], d[8]]).toEqual([50, 50, 7]);
  });
  it('noise gives the same result each time', () => {
    const a = edge(), b = edge();
    noise(a, 20); noise(b, 20);
    expect(a).toEqual(b);
    expect(a).not.toEqual(edge());
  });
});

describe('removeColor', () => {
  const row = () => px(255, 255, 255, 255, 250, 250, 250, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255);
  const alphas = (d: Uint8ClampedArray) => [3, 7, 11, 15, 19].map((i) => d[i]);
  it('clears every match, or only matches connected to the edge', () => {
    const all = row();
    removeColor(all, 5, 1, { on: true, color: '#ffffff', tolerance: 10, edgesOnly: false });
    expect(alphas(all)).toEqual([0, 0, 255, 0, 255]);
    const ring = new Uint8ClampedArray(5 * 5 * 4).fill(255); // white, black ring, white centre
    for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) if (x !== 2 || y !== 2) ring.set([0, 0, 0], (y * 5 + x) * 4);
    removeColor(ring, 5, 5, { on: true, color: '#ffffff', tolerance: 10, edgesOnly: true });
    expect(ring[3]).toBe(0);
    expect(ring[(2 * 5 + 2) * 4 + 3]).toBe(255);
  });
});
