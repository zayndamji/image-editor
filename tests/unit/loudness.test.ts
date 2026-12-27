import { describe, expect, it } from 'vitest';
import { applyOps, type Channels } from '../../src/lib/sound';
import { limit, loudness, truePeak } from '../../src/lib/loudness';

const db = (v: number) => 10 ** (v / 20);
const sine = (seconds: number, rate: number, hz: number, peak: number, phase = 0) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => db(peak) * Math.sin((2 * Math.PI * hz * i) / rate + phase));

describe('loudness (ITU-R BS.1770)', () => {
  it('measures a 997 Hz sine at -23 dBFS in both channels as -23 LUFS', () => {
    for (const rate of [44_100, 48_000, 96_000]) {
      const s = sine(5, rate, 997, -23);
      expect(Math.abs(loudness([s, s], rate) - -23)).toBeLessThan(0.1);
      expect(Math.abs(loudness([s], rate) - -26)).toBeLessThan(0.1);
    }
  });
  it('leaves out silence and very quiet parts, and says silence has no loudness', () => {
    const rate = 48_000, s = sine(5, rate, 997, -23), half = new Float32Array(rate * 15);
    half.set(s);
    half.set(sine(5, rate, 997, -60), rate * 8);
    expect(Math.abs(loudness([half, half], rate) - -23)).toBeLessThan(0.2);
    expect(loudness([new Float32Array(rate)], rate)).toBe(-Infinity);
    expect(Math.abs(loudness([sine(0.2, rate, 997, -23)], rate) - -26)).toBeLessThan(0.6);
  });
  it('finds peaks between the samples', () => {
    const s = sine(1, 48_000, 12_000, 0, Math.PI / 4);
    expect(Math.max(...s)).toBeLessThan(0.72);
    expect(truePeak([s])).toBeGreaterThan(0.97);
    expect(truePeak([s])).toBeLessThan(1.04);
  });
  it('limits peaks without changing quiet sound', () => {
    const rate = 48_000, s = sine(2, rate, 500, -20);
    s[rate] = 1;
    const out = limit([s], rate, db(-6))[0];
    expect(truePeak([out])).toBeLessThanOrEqual(db(-6) + 0.005);
    expect(out[rate / 4]).toBeCloseTo(s[rate / 4], 6);
    expect(out[rate * 1.9]).toBeCloseTo(s[rate * 1.9], 3);
  });
  it('brings a sound to a target level, keeping peaks under the cap', () => {
    const rate = 48_000, from: Channels = [sine(5, rate, 997, -30), sine(5, rate, 997, -30)];
    for (const target of [-14, -16, -23]) {
      const out = applyOps(from, rate, [{ type: 'loudness', target, peak: -1 }]);
      expect(Math.abs(loudness(out, rate) - target)).toBeLessThan(0.3);
      expect(truePeak(out)).toBeLessThanOrEqual(db(-1) + 0.005);
    }
    const spiky = sine(5, rate, 997, -30);
    for (let i = 1000; i < spiky.length; i += rate) spiky[i] = 0.9;
    const out = applyOps([spiky], rate, [{ type: 'loudness', target: -16, peak: -1 }]);
    expect(truePeak(out)).toBeLessThanOrEqual(db(-1) + 0.01);
    expect(Math.abs(loudness(out, rate) - -16)).toBeLessThan(1);
    expect(applyOps([new Float32Array(rate)], rate, [{ type: 'loudness', target: -16, peak: -1 }])[0].every((v) => v === 0)).toBe(true);
  });
});
