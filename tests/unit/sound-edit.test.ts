import { describe, expect, it } from 'vitest';
import { applyOps, blockPeaks, windowPeaks, type Channels } from '../../src/lib/sound';

const rate = 1000;
const steps: Channels = [Float32Array.from({ length: 4 * rate }, (_, i) => (Math.floor(i / rate) + 1) / 10)];
const at = (c: Float32Array, t: number) => Number(c[Math.round(t * rate)].toFixed(2));
const clip = (channels: Channels, r = rate) => () => ({ channels, rate: r });

describe('copy and paste', () => {
  it('puts a copied part in at a time, or in place of a part', () => {
    const part = clip([new Float32Array(rate).fill(0.9)]);
    const inserted = applyOps(steps, rate, [{ type: 'paste', from: 2, to: 2, clip: 'a' }], part)[0];
    expect(inserted.length).toBe(5 * rate);
    expect([at(inserted, 1.5), at(inserted, 2.5), at(inserted, 3.5)]).toEqual([0.2, 0.9, 0.3]);
    const over = applyOps(steps, rate, [{ type: 'paste', from: 1, to: 3, clip: 'a' }], part)[0];
    expect(over.length).toBe(3 * rate);
    expect([at(over, 0.5), at(over, 1.5), at(over, 2.5)]).toEqual([0.1, 0.9, 0.4]);
  });
  it('changes the clip to fit the sound it goes into', () => {
    const stereo: Channels = [steps[0], steps[0]];
    const out = applyOps(stereo, rate, [{ type: 'paste', from: 0, to: 0, clip: 'a' }], clip([new Float32Array(2 * rate).fill(0.5)], 2 * rate));
    expect(out.length).toBe(2);
    expect(Math.abs(out[1].length - 5 * rate)).toBeLessThan(5);
    expect(at(out[1], 0.5)).toBe(0.5);
    const mono = applyOps(steps, rate, [{ type: 'paste', from: 0, to: 0, clip: 'a' }], clip([new Float32Array(rate).fill(0.2), new Float32Array(rate).fill(0.6)]));
    expect(mono.length).toBe(1);
    expect(at(mono[0], 0.5)).toBe(0.4);
  });
  it('puts in silence, and repeats the sound', () => {
    const quiet = applyOps(steps, rate, [{ type: 'insert', at: 1, seconds: 2 }])[0];
    expect(quiet.length).toBe(6 * rate);
    expect([at(quiet, 0.5), at(quiet, 2), at(quiet, 3.5)]).toEqual([0.1, 0, 0.2]);
    const twice = applyOps(steps, rate, [{ type: 'repeat', times: 3 }])[0];
    expect(twice.length).toBe(12 * rate);
    expect(at(twice, 9.5)).toBe(0.2);
  });
});

describe('drawing a part of a sound', () => {
  const long = [Float32Array.from({ length: 100_000 }, (_, i) => (i === 50_000 ? 0.9 : i === 70_001 ? -0.7 : 0.1))];
  it('finds the same highest and lowest points from blocks as from the samples', () => {
    const blocks = blockPeaks(long);
    for (const [from, to] of [[0, 100_000], [49_000, 71_000], [49_990, 50_010]]) {
      const out = windowPeaks(long, blocks, from, to, 20);
      expect(out.length).toBe(40);
      expect(Math.max(...out)).toBeCloseTo(0.9);
      expect(Math.min(...out)).toBeCloseTo(from <= 70_001 && to > 70_001 ? -0.7 : 0);
    }
  });
});
