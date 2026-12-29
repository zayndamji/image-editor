import { expect, test } from 'vitest';
import { defaultDoc, type Doc } from '../../src/lib/doc';
import { keepsKind } from '../../src/lib/keeps-kind';

const clip = (change: Partial<Doc['clip']>): Doc => ({ ...defaultDoc, clip: { ...defaultDoc.clip, ...change } });

test('a video keeps its kind of file only while its picture is copied', () => {
  expect(keepsKind(defaultDoc, 10)).toBe(true);
  expect(keepsKind(clip({ mute: true }), 10)).toBe(true);
  expect(keepsKind(clip({ start: 2, fast: true }), 10)).toBe(true);
  expect(keepsKind(clip({ start: 2 }), 10)).toBe(false);
  expect(keepsKind(clip({ speed: 200 }), 10)).toBe(false);
  expect(keepsKind(clip({ fadeIn: 1 }), 10)).toBe(false);
  expect(keepsKind({ ...defaultDoc, adjust: { ...defaultDoc.adjust, brightness: 20 } }, 10)).toBe(false);
});
