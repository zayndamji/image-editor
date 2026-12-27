import { describe, expect, it } from 'vitest';
import { applyOps, eqBands } from '../../src/lib/sound';

const rate = 16_000;
const tone = (seconds: number, hz: number, loud = 0.25): Float32Array<ArrayBuffer> => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => loud * Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (a: Float32Array, from = 0, to = a.length / rate) => Math.sqrt(a.subarray(from * rate, to * rate).reduce((s, v) => s + v * v, 0) / ((to - from) * rate));
const gainDb = (hz: number, gains: number[]) => 20 * Math.log10(rms(applyOps([tone(1, hz)], rate, [{ type: 'eq', gains }])[0], 0.2, 0.8) / rms(tone(1, hz), 0.2, 0.8));
const crossings = (a: Float32Array) => { let n = 0; for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 && a[i] >= 0) n++; return n; };

describe('sound effects', () => {
  it('raises and lowers each band of the equalizer, and leaves the far end alone', () => {
    expect(eqBands.map((b) => b.name)).toEqual(['Bass', 'Low mids', 'Mids', 'High mids', 'Treble']);
    expect(gainDb(40, [9, 0, 0, 0, 0])).toBeCloseTo(9, 0);
    expect(Math.abs(gainDb(3000, [9, 0, 0, 0, 0]))).toBeLessThan(0.3);
    expect(gainDb(1000, [0, 0, -9, 0, 0])).toBeCloseTo(-9, 0);
    expect(gainDb(7500, [0, 0, 0, 0, 6])).toBeCloseTo(6, 0);
    expect(Math.abs(gainDb(100, [0, 0, 0, 0, 6]))).toBeLessThan(0.3);
    const same = applyOps([tone(1, 500)], rate, [{ type: 'eq', gains: [0, 0, 0, 0, 0] }])[0];
    expect(same[1000]).toBeCloseTo(tone(1, 500)[1000], 6);
  });
  it('changes pitch and keeps the length', () => {
    for (const [semitones, hz] of [[12, 400], [-12, 100], [7, 299.66]]) {
      const out = applyOps([tone(2, 200)], rate, [{ type: 'pitch', semitones }])[0];
      expect(out.length).toBe(2 * rate);
      expect(Math.abs(crossings(out.subarray(rate / 2, rate * 1.5)) - hz)).toBeLessThan(hz * 0.03);
    }
  });
  it('adds echoes that die away, and makes room for them', () => {
    const from = new Float32Array(rate);
    from[0] = 0.8;
    const out = applyOps([from], rate, [{ type: 'echo', delay: 0.5, repeats: 50, mix: 50 }])[0];
    expect(out[0]).toBeCloseTo(0.8, 5);
    expect(out[rate / 2]).toBeCloseTo(0.4, 5);
    expect(out[rate]).toBeCloseTo(0.2, 5);
    expect(out.length).toBeGreaterThan(rate * 3);
    expect(out.length).toBeLessThan(rate * 10);
  });
  it('turns loud parts down with the compressor and leaves quiet ones', () => {
    const from = new Float32Array(rate * 2);
    from.set(tone(1, 500, 0.02));
    from.set(tone(1, 500, 0.8), rate);
    const out = applyOps([from], rate, [{ type: 'compress', threshold: -20, ratio: 4, makeup: 0 }])[0];
    expect(rms(out, 0.2, 0.8)).toBeCloseTo(rms(from, 0.2, 0.8), 3);
    const down = 20 * Math.log10(rms(out, 1.2, 1.8) / rms(from, 1.2, 1.8));
    expect(down).toBeLessThan(-10);
    expect(down).toBeGreaterThan(-16);
  });
});
