import { describe, expect, it } from 'vitest';
import { defaultDoc, Picture, type Doc, type TextItem } from '../../src/lib/doc';
import { copyObject, findObject, moveObject, nameObject, removeObject, resized, snapMiddle, turned } from '../../src/lib/objects';

const text: TextItem = { id: 1, text: 'Hello\nworld', x: 0.5, y: 0.5, size: 10, color: '#ffffff', opacity: 100, angle: 0, font: 'sans-serif', bold: false, outline: false, repeat: false };
const doc: Doc = {
  ...defaultDoc,
  text: [text],
  stamps: [{ id: 2, name: 'logo.png', picture: new Picture('p', 1, 1, new Uint8ClampedArray(4)), x: 0.2, y: 0.2, size: 25, opacity: 100, angle: 0, repeat: false }],
  marks: [{ id: 3, kind: 'step', points: [[10, 10]], color: '#000000', size: 1, fill: false, n: 4 }, { id: 4, kind: 'pen', points: [[0, 0], [10, 10]], color: '#000000', size: 1, fill: false }],
  hide: [{ id: 5, x: 10, y: 10, w: 20, h: 20, style: 'solid', color: '#000000', strength: 50, shape: 'free', points: [[10, 10], [30, 10], [30, 30]] }],
};
// A finished image of 200 x 100, which shows the original at half its size.
const frame = { out: { w: 200, h: 100 }, toImage: [0.5, 0, 0, 0.5, 0, 0] as [number, number, number, number, number, number] };

describe('things on the picture', () => {
  it('finds one by its kind and id', () => {
    expect(findObject(doc, 'text', 1)).toBe(text);
    expect(findObject(doc, 'draw', 1)).toBeUndefined();
  });
  it('moves texts by a share of the image, and drawn things in their own pixels', () => {
    expect(moveObject(doc, 'text', 1, 20, -10, frame).text[0]).toMatchObject({ x: 0.6, y: 0.4 });
    expect(moveObject(doc, 'text', 1, 1000, 0, frame).text[0].x).toBe(1);
    expect(moveObject(doc, 'draw', 4, 5, 5, frame).marks[1].points).toEqual([[10, 10], [20, 20]]);
    expect(moveObject(doc, 'hide', 5, 5, 0, frame).hide[0]).toMatchObject({ x: 20, y: 10, points: [[20, 10], [40, 10], [40, 30]] });
  });
  it('removes one', () => {
    expect(removeObject(doc, 'picture', 2).stamps).toEqual([]);
    expect(removeObject(doc, 'draw', 3).marks).toHaveLength(1);
  });
  it('duplicates one a little further along, and counts a new step', () => {
    const two = copyObject(doc, 'text', 1, 9, 10, 10, frame);
    expect(two.text).toHaveLength(2);
    expect(two.text[1]).toMatchObject({ id: 9, x: 0.55, y: 0.6 });
    expect(copyObject(doc, 'draw', 3, 9, 0, 0, frame).marks[2]).toMatchObject({ id: 9, n: 5 });
    expect(copyObject(doc, 'text', 7, 9, 0, 0, frame)).toBe(doc);
  });
  it('names each for the keyboard and screen readers', () => {
    expect(nameObject(doc, 'text', 1)).toBe('Text “Hello world”');
    expect(nameObject(doc, 'picture', 2)).toBe('Picture logo.png');
    expect(nameObject(doc, 'draw', 3)).toBe('Step 4');
    expect(nameObject(doc, 'draw', 4)).toBe('Pen drawing');
    expect(nameObject(doc, 'hide', 5)).toBe('Covered area 1');
  });
});

describe('handles', () => {
  it('resizes by how much further from the middle the pointer is', () => {
    expect(resized(10, [0, 0], [3, 4], [6, 8], 1, 50)).toBe(20);
    expect(resized(10, [0, 0], [3, 4], [60, 80], 1, 50)).toBe(50);
    expect(resized(10, [0, 0], [0, 0], [6, 8], 1, 50)).toBe(10);
  });
  it('turns towards the pointer, and by 15 degrees with Shift', () => {
    expect(turned([0, 0], [0, -10])).toBe(0);
    expect(turned([0, 0], [10, 0])).toBe(90);
    expect(turned([0, 0], [-10, 0])).toBe(-90);
    expect(turned([0, 0], [10, -5], true)).toBe(60);
    expect(turned([0, 0], [-1, 10], true)).toBe(180);
  });
  it('snaps to the middle and says so', () => {
    expect(snapMiddle(0.495)).toEqual({ v: 0.5, snapped: true });
    expect(snapMiddle(0.4)).toEqual({ v: 0.4, snapped: false });
    expect(snapMiddle(1.2)).toEqual({ v: 1, snapped: false });
  });
});
