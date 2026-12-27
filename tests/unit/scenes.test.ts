import { expect, test } from 'vitest';
import { SilenceFinder, findSilences } from '../../src/lib/audio/silence';
import { partsAt, partsWithout } from '../../src/lib/parts';
import { SceneFinder, sceneSize } from '../../src/lib/scenes';

const picture = (paint: (x: number, y: number) => [number, number, number]) => {
  const { w, h } = sceneSize, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...paint(x, y), 255], (y * w + x) * 4);
  return d;
};
const forest = (shift = 0) => picture((x, y) => [40 + ((x + shift) % 9) * 4, 90 + (y % 7) * 8, 40]), sea = () => picture((_, y) => [30, 80, 160 + y * 2]);

test('finds a new scene, but no movement, no fade and no flash', () => {
  const f = new SceneFinder();
  for (let i = 0; i < 30; i++) f.push(i / 10, i === 10 ? picture(() => [255, 255, 255]) : i < 20 ? forest(i) : sea());
  expect(f.cuts()).toEqual([2]);
  const fade = new SceneFinder();
  for (let i = 0; i < 40; i++) fade.push(i / 10, picture(() => [i * 6, i * 6, i * 6]));
  expect(fade.cuts()).toEqual([]);
  expect(new SceneFinder().cuts()).toEqual([]);
});

test('finds the same silences when the sound comes in pieces of any size', () => {
  const rate = 8000, sound = Float32Array.from({ length: rate * 3 }, (_, i) => (i > rate && i < rate * 2.2 ? 0 : Math.sin(i / 3) / 2));
  const f = new SilenceFinder(rate, -40, 0.5);
  for (let at = 0, n = 1; at < sound.length; at += n, n = (n * 7) % 997 + 1) f.push([sound.subarray(at, at + n)]);
  const [span, ...none] = f.end();
  expect(none).toEqual([]);
  expect(span.from).toBeCloseTo(1, 1);
  expect(span.to).toBeCloseTo(2.2, 1);
  expect([span]).toEqual(findSilences([sound], rate, -40, 0.5));
});

test('leaves out quiet stretches with a little room, and splits at times', () => {
  expect(partsWithout(10, [{ from: 2, to: 4 }, { from: 9, to: 10 }], 0.1)).toEqual([{ from: 0, to: 2.1, keep: true }, { from: 2.1, to: 3.9, keep: false }, { from: 3.9, to: 9.1, keep: true }, { from: 9.1, to: 10, keep: false }]);
  expect(partsWithout(10, [{ from: 0, to: 1 }], 0.1)).toEqual([{ from: 0, to: 0.9, keep: false }, { from: 0.9, to: 10, keep: true }]);
  expect(partsWithout(10, [], 0.1)).toEqual([]);
  expect(partsWithout(10, [{ from: 0, to: 10 }], 0.1)).toEqual([]); // all of it is quiet, so nothing would be left
  expect(partsAt(10, [3, 7]).map((p) => [p.from, p.to])).toEqual([[0, 3], [3, 7], [7, 10]]);
  expect(partsAt(10, [])).toEqual([]);
});
