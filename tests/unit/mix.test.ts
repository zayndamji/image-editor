import { expect, it } from 'vitest';
import { layerGain, mixInto, type Layer } from '../../src/lib/mix';
import type { Channels } from '../../src/lib/sound';

const layer: Layer = { at: 2, volume: 0, fadeIn: 1, fadeOut: 2, loop: false };
it('fades a layer in and out around its own time', () => {
  expect([1.9, 2, 2.5, 3, 5, 6, 7].map((t) => layerGain(layer, 5, 20, t))).toEqual([0, 0, 0.5, 1, 1, 0.5, 0]);
  expect(layerGain(layer, 50, 10, 9)).toBe(0.5); // it fades before the video ends, too
  expect(layerGain({ ...layer, loop: true }, 5, 20, 15)).toBe(1);
  expect(layerGain({ ...layer, volume: -6 }, 5, 20, 4)).toBeCloseTo(0.501, 2);
});
it('adds one sound to another without going over the top', () => {
  const f = (...v: number[]) => new Float32Array(v), stereo: Channels = [f(0.5, 0.5, 0.9), f(0, 0, 0)];
  mixInto(stereo, [f(0.25, 0.25, 0.25)], 10, 0, (t) => (t < 0.05 ? 0 : 1));
  expect([...stereo[0]].map((v) => Math.round(v * 100) / 100)).toEqual([0.5, 0.75, 1]);
  expect([...stereo[1]]).toEqual([0, 0.25, 0.25]);
  const mono: Channels = [f(0)];
  mixInto(mono, [f(1), f(0)], 10, 0, () => 1);
  expect(mono[0][0]).toBe(0.5);
});
