import { describe, expect, it } from 'vitest';
import { conform, joinSounds, mixSounds, splitAtPauses, splitByTime, splitEqual } from '../../src/lib/audio/combine';
import type { Channels } from '../../src/lib/sound';

const rate = 1000;
const flat = (seconds: number, value: number): Channels => [new Float32Array(seconds * rate).fill(value)];

describe('joining sounds', () => {
  it('puts them one after another', () => {
    const out = joinSounds([flat(1, 0.1), flat(2, 0.2)], rate, 0)[0];
    expect(out.length).toBe(3 * rate);
    expect([out[10], out[1500]].map((v) => v.toFixed(2))).toEqual(['0.10', '0.20']);
  });
  it('overlaps them with a crossfade, no longer than half of the shorter one', () => {
    const out = joinSounds([flat(2, 0.4), flat(2, 0.4)], rate, 1)[0];
    expect(out.length).toBe(3 * rate);
    expect(out[1500]).toBeCloseTo(0.4 * Math.SQRT2, 2);
    expect(out[10]).toBeCloseTo(0.4);
    expect(joinSounds([flat(2, 0.4), flat(1, 0.4)], rate, 9)[0].length).toBe(2.5 * rate);
  });
  it('gives sounds the same rate and channels first', () => {
    const { parts, rate: to } = conform([{ channels: flat(1, 0.5), rate: 1000 }, { channels: [flat(1, 0.25)[0], flat(1, 0.25)[0]], rate: 2000 }]);
    expect(to).toBe(2000);
    expect(parts.map((p) => p.length)).toEqual([2, 2]);
    expect(Math.abs(parts[0][0].length - 2000)).toBeLessThan(5);
    expect(parts[0][1][1000]).toBeCloseTo(0.5, 3);
  });
});

describe('mixing sounds', () => {
  it('adds them, each from its own time and at its own volume', () => {
    const out = mixSounds([{ channels: flat(2, 0.2), offset: 0, db: 0 }, { channels: flat(2, 0.4), offset: 1, db: -6.0206 }], rate)[0];
    expect(out.length).toBe(3 * rate);
    expect(out[500]).toBeCloseTo(0.2);
    expect(out[1500]).toBeCloseTo(0.4);
    expect(out[2500]).toBeCloseTo(0.2);
    expect(mixSounds([{ channels: flat(1, 0.9), offset: 0, db: 0 }, { channels: flat(1, 0.9), offset: 0, db: 0 }], rate)[0][5]).toBe(1);
  });
});

describe('splitting a sound', () => {
  it('by time, leaving no crumb at the end', () => {
    expect(splitByTime(10, 4)).toEqual([{ from: 0, to: 4 }, { from: 4, to: 8 }, { from: 8, to: 10 }]);
    expect(splitByTime(8.001, 4)).toEqual([{ from: 0, to: 4 }, { from: 4, to: 8.001 }]);
  });
  it('into equal parts', () => {
    expect(splitEqual(9, 3)).toEqual([{ from: 0, to: 3 }, { from: 3, to: 6 }, { from: 6, to: 9 }]);
  });
  it('in the middle of each pause', () => {
    const c = new Float32Array(10 * rate).fill(0.5);
    c.fill(0, 3 * rate, 5 * rate);
    c.fill(0, 9 * rate);
    expect(splitAtPauses([c], rate, -40, 1)).toEqual([{ from: 0, to: 4 }, { from: 4, to: 10 }]);
  });
});
