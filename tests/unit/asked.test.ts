import { expect, test } from 'vitest';
import { defaultSettings, sameAsked } from '../../src/lib/doc';

test('compares only the options that shape this kind of file', () => {
  const s = defaultSettings;
  expect(sameAsked(s, { ...s, format: 'webp' }, false)).toBe(false);
  expect(sameAsked(s, { ...s, format: 'webp' }, true)).toBe(true);
  expect(sameAsked(s, { ...s, video: { ...s.video, quality: 9 } }, false)).toBe(true);
  expect(sameAsked(s, { ...s, video: { ...s.video, quality: 9 } }, true)).toBe(false);
});
