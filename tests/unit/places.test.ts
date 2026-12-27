import { expect, test } from 'vitest';
import { boxArea } from '../../src/lib/area';
import { defaultDoc, type Doc, type HideBox } from '../../src/lib/doc';
import { movePlaces } from '../../src/lib/places';
import { withoutPerspective, withPerspective, type Corners } from '../../src/lib/warp';

const hide = (id: number, x: number): HideBox => ({ id, x, y: 10, w: 20, h: 20, style: 'solid', color: '#000000', strength: 50 });
const small = { w: 100, h: 100 }, large = { w: 200, h: 400 };

test('puts new areas and strokes in the same place on a photo of another size, and leaves its own alone', () => {
  const own = hide(1, 7), before: Doc = { ...defaultDoc, hide: [own] };
  const after: Doc = { ...before, hide: [own, hide(2, 50)], area: boxArea(10, 10, 40, 40), retouch: [{ id: 3, kind: 'clone', points: [[10, 20]], size: 5, hard: 50, strength: 100, dx: 5, dy: 5 }] };
  const r = movePlaces(before, after, small, large);
  expect(r.hide[0]).toBe(own);
  expect(r.hide[1]).toMatchObject({ x: 100, y: 40, w: 40, h: 80 });
  expect(r.area).toMatchObject({ x: 20, y: 40, w: 80, h: 160 });
  expect(r.retouch[0]).toMatchObject({ points: [[20, 80]], dx: 10, dy: 20 });
  expect(movePlaces(before, after, small, { ...small })).toBe(after);
});

test('moves the corners of perspective, with the crop they make', () => {
  const corners: Corners = [[10, 10], [90, 10], [90, 90], [10, 90]], after = { ...defaultDoc, ...withPerspective(defaultDoc, corners, true, 100, 100) };
  const r = movePlaces(defaultDoc, after, small, large);
  expect(r.perspective!.corners[2]).toEqual([180, 360]);
  expect(r.shape.crop!.w).toBeCloseTo(160, 0);
});

test('taking perspective away brings back the crop from before', () => {
  const shape = { ...defaultDoc.shape, crop: { x: 5, y: 5, w: 50, h: 50 }, angle: 3 }, corners: Corners = [[10, 10], [90, 20], [90, 90], [10, 90]];
  const once = withPerspective({ perspective: null, shape }, corners, true, 100, 100), twice = withPerspective(once, corners, true, 100, 100);
  expect(twice.shape.crop).not.toEqual(shape.crop);
  expect(withoutPerspective(twice)).toEqual({ perspective: null, shape });
});
