import { expect, test } from 'vitest';
import { carry } from '../../src/lib/carry';
import { defaultDoc } from '../../src/lib/doc';

const stand = { w: 1600, h: 1200 };
test('settings that fit any picture come along', () => {
  const plan = { ...defaultDoc, adjust: { ...defaultDoc.adjust, brightness: 20 }, clip: { ...defaultDoc.clip, speed: 200, start: 3 } };
  const doc = carry(plan, stand, { w: 300, h: 200 });
  expect(doc.adjust.brightness).toBe(20);
  expect(doc.clip.speed).toBe(200);
  expect(doc.clip.start).toBe(0); // a time on the stand-in means nothing in the real video
});
test('a crop keeps its shape on a picture of another shape', () => {
  const plan = { ...defaultDoc, shape: { ...defaultDoc.shape, crop: { x: 200, y: 0, w: 1200, h: 1200 } } };
  const { crop } = carry(plan, stand, { w: 300, h: 200 }).shape;
  expect(crop).toMatchObject({ w: 200, h: 200 });
});
test('places on the picture stay behind', () => {
  const plan = { ...defaultDoc, hide: [{ id: 1, x: 0, y: 0, w: 10, h: 10, style: 'solid' as const, color: '#000', strength: 50 }] };
  expect(carry(plan, stand, { w: 300, h: 200 }).hide).toEqual([]);
});
