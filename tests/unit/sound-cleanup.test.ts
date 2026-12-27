import { describe, expect, it } from 'vitest';
import { applyOps, type Channels } from '../../src/lib/sound';
import { findSilences } from '../../src/lib/audio/silence';
import { fft } from '../../src/lib/audio/fft';

const rate = 16_000;
const tone = (seconds: number, hz = 500, loud = 0.4): Float32Array<ArrayBuffer> => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => loud * Math.sin((2 * Math.PI * hz * i) / rate));
/** Repeatable noise, from -1 to 1 times `loud`. */
const noise = (length: number, loud: number) => { let s = 1; return Float32Array.from({ length }, () => { s = (s * 48_271) % 2_147_483_647; return loud * ((s / 2_147_483_647) * 2 - 1); }); };
const join = (...parts: Float32Array[]) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const rms = (a: Float32Array, from: number, to: number) => Math.sqrt(a.subarray(from * rate, to * rate).reduce((s, v) => s + v * v, 0) / Math.round((to - from) * rate));

describe('silence', () => {
  const talk: Channels = [join(tone(1), new Float32Array(2 * rate), tone(1), new Float32Array(0.3 * rate), tone(1))];
  it('finds pauses of at least the shortest length', () => {
    const found = findSilences(talk, rate, -40, 0.5);
    expect(found.length).toBe(1);
    expect(found[0].from).toBeCloseTo(1, 1);
    expect(found[0].to).toBeCloseTo(3, 1);
    expect(findSilences(talk, rate, -40, 0.2).length).toBe(2);
    expect(findSilences([new Float32Array(rate)], rate, -40, 0.5)).toEqual([{ from: 0, to: 1 }]);
  });
  it('shortens long pauses, leaving the asked for amount, and all of them at the ends', () => {
    const out = applyOps(talk, rate, [{ type: 'shorten', threshold: -40, pause: 0.5, keep: 0.2 }])[0];
    expect(out.length / rate).toBeCloseTo(3.5, 1);
    const edges = [join(new Float32Array(rate), tone(1), new Float32Array(rate))];
    expect(applyOps(edges, rate, [{ type: 'shorten', threshold: -40, pause: 0.5, keep: 0.2 }])[0].length / rate).toBeCloseTo(1.2, 1);
    expect(talk[0].length).toBe(5.3 * rate);
  });
});

describe('noise reduction', () => {
  it('has a Fourier transform that goes there and back', () => {
    const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i / 3) + (i % 5)), im = new Float64Array(64), was = re.slice();
    fft(re, im);
    expect(re[0]).toBeCloseTo(was.reduce((a, b) => a + b), 6);
    fft(re, im, true);
    re.forEach((v, i) => expect(v).toBeCloseTo(was[i], 8));
  });
  const n = noise(4 * rate, 0.05), voice = join(new Float32Array(rate), tone(2), new Float32Array(rate));
  const noisy: Channels = [Float32Array.from(voice, (v, i) => v + n[i])];
  it('lowers steady noise and keeps the sound, from a chosen quiet part or one it finds', () => {
    for (const from of [{ from: 0, to: 0.8 }, null]) {
      const out = applyOps(noisy, rate, [{ type: 'denoise', noise: from, amount: 30 }])[0];
      expect(out.length).toBe(noisy[0].length);
      expect(rms(out, 0.1, 0.9)).toBeLessThan(rms(noisy[0], 0.1, 0.9) / 4);
      expect(rms(out, 3.2, 3.9)).toBeLessThan(rms(noisy[0], 3.2, 3.9) / 4);
      expect(rms(out, 1.5, 2.5)).toBeGreaterThan(rms(voice, 1.5, 2.5) * 0.9);
      expect(rms(out, 1.5, 2.5)).toBeLessThan(rms(voice, 1.5, 2.5) * 1.1);
    }
  });
  it('changes nothing at 0 dB', () => {
    const out = applyOps(noisy, rate, [{ type: 'denoise', noise: null, amount: 0 }])[0];
    for (let i = 0; i < out.length; i += 997) expect(out[i]).toBeCloseTo(noisy[0][i], 4);
  });
});
