import { expect, test } from 'vitest';
import { canCopy, kindOf, resolve, share } from '../../src/lib/asked';
import { defaultDoc, defaultSettings, type Settings } from '../../src/lib/doc';
import type { VideoInfo } from '../../src/lib/video';

const none: Settings = { ...defaultSettings, convert: false, smaller: false }, jpg = { format: 'jpeg' as const };
const info: VideoInfo = { duration: 10, fps: 30, bitrate: 8e6, codec: 'avc', sound: 'aac', hdr: null, ramp: null, kind: 'mov' }, mov = { format: 'mov' as const, video: { info } };

test('compressing a photo keeps its kind of file', () => {
  const s = { ...none, smaller: true, quality: 60 };
  expect(kindOf(s, jpg)).toBe('jpeg');
  expect(resolve(s, jpg, defaultDoc)).toMatchObject({ format: 'jpeg', quality: 60, neverLarger: true });
});
test('converting a photo keeps its quality high', () => {
  expect(resolve({ ...none, convert: true, format: 'webp', quality: 30, mode: 'size' }, jpg, defaultDoc)).toMatchObject({ format: 'webp', quality: 92, mode: 'quality', neverLarger: false });
  expect(resolve({ ...none, convert: true, format: 'png' }, jpg, defaultDoc).lossless).toBe(true);
});
test('both together do both', () => {
  expect(resolve({ ...none, convert: true, smaller: true, format: 'avif', quality: 50 }, jpg, defaultDoc)).toMatchObject({ format: 'avif', quality: 50 });
});
test('a video is copied into another kind of file where it fits, and else made again', () => {
  const to = (format: Settings['video']['format']): Settings => ({ ...none, convert: true, video: { ...none.video, format } });
  expect(resolve(to('mp4'), mov, defaultDoc).video.mode).toBe('copy');
  expect(resolve(to('webm'), mov, defaultDoc).video).toMatchObject({ mode: 'quality', quality: 85 });
  expect(resolve(to('webm'), mov, defaultDoc)).toMatchObject({ smaller: false, neverLarger: false });
  expect(resolve(to('mp4'), mov, { ...defaultDoc, clip: { ...defaultDoc.clip, speed: 200 } }).video.mode).toBe('quality');
  expect(canCopy({ ...info, sound: 'pcm-s16' }, 'mp4')).toBe(false);
  expect(resolve({ ...none, smaller: true }, mov, defaultDoc).video.format).toBe('mov');
});
test('one tool used on all files leaves what the other tool set', () => {
  const next = share({ ...none, smaller: true, quality: 40 }, { ...none, convert: true, format: 'png' }, 'compress', jpg);
  expect(next).toMatchObject({ smaller: true, quality: 40, convert: true, format: 'png' });
});
