import { expect, it } from 'vitest';
import { defaultDoc } from '../../src/lib/doc';
import { apply } from '../../src/lib/geometry';
import { fullMatrix, layout } from '../../src/lib/layout';

const framed = (change: Partial<typeof defaultDoc.frame>) => ({ ...defaultDoc, frame: { ...defaultDoc.frame, ...change } });

it('gives each side of the border its own width', () => {
  const doc = framed({ sides: [5, 10, 20, 0] });
  const l = layout(doc, 200, 100);
  expect(l.borders).toEqual([5, 10, 20, 0]); // percentages of the shorter side, 100
  expect(l.out).toEqual({ w: 210, h: 125 });
  expect(apply(fullMatrix(doc, 200, 100), 0, 0)).toEqual({ x: 0, y: 5 });
});
it('uses one width for all sides without that', () => {
  expect(layout(framed({ border: 10 }), 200, 100).borders).toEqual([10, 10, 10, 10]);
});
it('makes room for a shadow all around', () => {
  const doc = framed({ shadow: 50 }), l = layout(doc, 200, 100);
  expect(l.room).toBeGreaterThan(2);
  expect(l.out).toEqual({ w: 200 + l.room * 2, h: 100 + l.room * 2 });
  expect(apply(fullMatrix(doc, 200, 100), 0, 0)).toEqual({ x: l.room, y: l.room });
});
