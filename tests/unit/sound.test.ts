import { describe, expect, it } from 'vitest';
import { applyOps, nearRate, outputBytes, peaks, Resampler, Stretcher, type Channels } from '../../src/lib/sound';

const rate = 8000;
const tone = (seconds: number, hz = 200, loud = 0.5): Float32Array<ArrayBuffer> => Float32Array.from({ length: seconds * rate }, (_, i) => loud * Math.sin((2 * Math.PI * hz * i) / rate));
const crossings = (a: Float32Array) => { let n = 0; for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 && a[i] >= 0) n++; return n; };
const most = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('sound edits', () => {
  it('keeps, removes and silences a part, on every channel', () => {
    const steps: Channels = [Float32Array.from({ length: 4 * rate }, (_, i) => Math.floor(i / rate) / 10), tone(4)];
    const kept = applyOps(steps, rate, [{ type: 'keep', from: 1, to: 3 }]);
    expect(kept.map((c) => c.length)).toEqual([2 * rate, 2 * rate]);
    expect(kept[0][rate / 2]).toBeCloseTo(0.1);
    const cut = applyOps(steps, rate, [{ type: 'remove', from: 1, to: 3 }]);
    expect(cut[0].length).toBe(2 * rate);
    expect(cut[0][rate * 1.5]).toBeCloseTo(0.3);
    const quiet = applyOps(steps, rate, [{ type: 'silence', from: 1, to: 3 }]);
    expect(quiet[0].length).toBe(4 * rate);
    expect(quiet[1].slice(rate + 100, 3 * rate - 100).every((v) => v === 0)).toBe(true);
    expect(quiet[0][rate * 3.5]).toBeCloseTo(0.3);
  });
  it('leaves no click where a part was removed', () => {
    const cut = applyOps([new Float32Array(3 * rate).fill(0.8)], rate, [{ type: 'remove', from: 1, to: 2 }])[0];
    expect(Math.abs(cut[rate])).toBeLessThan(0.1);
  });
  it('changes volume without going over the top, and levels to just under it', () => {
    expect(most(applyOps([tone(1)], rate, [{ type: 'volume', db: -6 }])[0])).toBeCloseTo(0.25, 2);
    expect(most(applyOps([tone(1)], rate, [{ type: 'volume', db: 20 }])[0])).toBe(1);
    expect(most(applyOps([tone(1, 200, 0.1), tone(1, 200, 0.05)], rate, [{ type: 'level' }])[0])).toBeCloseTo(0.891, 2);
    expect(most(applyOps([new Float32Array(100)], rate, [{ type: 'level' }])[0])).toBe(0);
  });
  it('fades, also when the fades are longer than the sound', () => {
    const f = applyOps([new Float32Array(2 * rate).fill(1)], rate, [{ type: 'fade', in: 1, out: 0.5 }])[0];
    expect(f[0]).toBe(0);
    expect(f[rate / 2]).toBeCloseTo(0.5, 2);
    expect(f[rate * 1.25]).toBe(1);
    expect(f.at(-1)).toBeCloseTo(0, 2);
    expect(applyOps([new Float32Array(10).fill(1)], rate, [{ type: 'fade', in: 9, out: 9 }])[0].every((v) => v >= 0 && v <= 1)).toBe(true);
  });
  it('changes speed and keeps the pitch', () => {
    for (const percent of [50, 80, 150, 200]) {
      const out = applyOps([tone(2)], rate, [{ type: 'speed', percent }])[0], seconds = 2 / (percent / 100);
      expect(out.length).toBe(Math.round(seconds * rate));
      expect(Math.abs(crossings(out) / seconds - 200)).toBeLessThan(6);
      expect(most(out)).toBeLessThan(0.56);
      expect(most(out.slice(rate / 4, rate / 2))).toBeGreaterThan(0.42);
    }
  });
  it('changes speed piece by piece, exactly as it does all at once', () => {
    const whole = [tone(2), tone(2, 300)], want = applyOps(whole, rate, [{ type: 'speed', percent: 150 }]), s = new Stretcher(rate, 2, 1.5), got: number[][] = [[], []];
    const take = (c: Channels) => c.forEach((v, i) => got[i].push(...v));
    for (let at = 0; at < 2 * rate; at += 700) take(s.push(whole.map((c) => c.slice(at, at + 700))));
    take(s.end());
    expect(got[0].length).toBe(want[0].length);
    expect(got[1].every((v, i) => Math.abs(v - want[1][i]) < 1e-6)).toBe(true);
  });
  it('changes the sample rate piece by piece', () => {
    const from = tone(1), r = new Resampler(1, rate, 11_025), got: number[] = [];
    for (let at = 0; at < rate; at += 333) got.push(...r.push([from.slice(at, at + 333)])[0]);
    got.push(...r.end()[0]);
    expect(Math.abs(got.length - 11_025)).toBeLessThan(3);
    for (let i = 50; i < 10_900; i += 97) expect(Math.abs(got[i] - 0.5 * Math.sin((2 * Math.PI * 200 * i) / 11_025))).toBeLessThan(0.003);
  });
  it('plays backwards, works in order, and never changes the original', () => {
    const a = Float32Array.from([1, 2, 3, 4].map((v) => v / 10)), before = [...a];
    expect([...applyOps([a], rate, [{ type: 'reverse' }])[0]]).toEqual(before.toReversed());
    applyOps([a], rate, [{ type: 'volume', db: 6 }, { type: 'reverse' }, { type: 'fade', in: 1, out: 1 }]);
    expect([...a]).toEqual(before);
    expect(applyOps([a], rate, [])[0]).not.toBe(a);
  });
  it('finds the lowest and highest point of each slice', () => {
    expect([...peaks([Float32Array.from([0, 0.5, -1, 0]), Float32Array.from([0, 0, 0, 0.25])], 2)]).toEqual([0, 0.5, -1, 0.25]);
  });
});

describe('output size', () => {
  it('starts at a data rate near the source', () => {
    expect(nearRate(160, 64_300)).toBe(64);
    expect(nearRate(96, 100_000)).toBe(96);
    expect(nearRate(128, 1_411_200)).toBe(128);
    expect(nearRate(96, 8_000)).toBe(32);
  });
  it('estimates the size of each kind', () => {
    const s = { format: 'mp3' as const, kbps: 128, mono: false, tags: true };
    expect(outputBytes(s, 10, 44_100, 2)).toBe(160_000);
    expect(outputBytes({ ...s, format: 'wav' }, 1, 44_100, 2)).toBe(176_400);
    expect(outputBytes({ ...s, format: 'flac', mono: true }, 1, 10_000, 2)).toBe(12_000);
  });
});
