import { describe, expect, it } from 'vitest';
import { detectFormat, outputName } from '../../src/lib/files';
import { hdrCorrection } from '../../src/lib/hdr';
import { aimBelow, av1Crf, av1Preset, clipRange, timeLeftText, containSize, evenSize, nextBitrate, nextQuantizer, noClip, quantizerFor, roomToConvert, soundRateFor, readTime, timeText, videoBitrate } from '../../src/lib/video';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe('video files', () => {
  it('detects videos from content and still tells HEIC and AVIF apart', () => {
    expect(detectFormat(bytes([0, 0, 0, 20], 'ftypqt  '))).toBe('mov');
    for (const brand of ['isom', 'mp42', 'avc1', 'M4V ', 'iso5']) expect(detectFormat(bytes([0, 0, 0, 20], 'ftyp', brand))).toBe('mp4');
    expect(detectFormat(bytes([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x82, 0x84], 'webm'))).toBe('webm');
    expect(detectFormat(bytes([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x82, 0x88], 'matroska'))).toBe('mkv');
    expect(detectFormat(bytes([0, 0, 0, 28], 'ftypheic'))).toBe('heic');
    expect(detectFormat(bytes([0, 0, 0, 28], 'ftypavif'))).toBe('avif');
  });
  it('names video outputs', () => {
    expect(outputName('IMG_1.MOV', 'mp4')).toBe('IMG_1.mp4');
    expect(outputName('IMG_1.MOV', 'mov')).toBe('IMG_1-edited.mov');
  });
});

describe('time', () => {
  it('writes and reads times', () => {
    expect(timeText(3.26)).toBe('0:03.2');
    expect(timeText(125)).toBe('2:05.0');
    expect(timeText(3725.5)).toBe('1:02:05.5');
    expect(readTime('2:05.5')).toBe(125.5);
    expect(readTime('7')).toBe(7);
    expect(readTime('1:02:05')).toBe(3725);
    expect(readTime('abc')).toBeNull();
    expect(readTime('')).toBeNull();
  });
  it('keeps a trim inside the video and never empty', () => {
    const clip = noClip;
    expect(clipRange(clip, 10)).toEqual({ start: 0, end: 10, trimmed: false });
    expect(clipRange({ ...clip, start: 2, end: 5 }, 10)).toEqual({ start: 2, end: 5, trimmed: true });
    expect(containSize({ w: 1080, h: 1920 }, { w: 1920, h: 1080 })).toEqual({ w: 606, h: 1080 });
    expect(containSize({ w: 640, h: 360 }, { w: 1920, h: 1080 })).toEqual({ w: 1920, h: 1080 });
    const late = clipRange({ ...clip, start: 50, end: 60 }, 10);
    expect(late.end).toBe(10);
    expect(late.end - late.start).toBeGreaterThan(0.05);
  });
});

describe('bitrates', () => {
  it('grows with quality and size, and less than doubles at 60 frames per second', () => {
    expect(videoBitrate(70, 1920, 1080, 30)).toBeGreaterThan(videoBitrate(40, 1920, 1080, 30));
    expect(videoBitrate(50, 3840, 2160, 30)).toBeGreaterThan(videoBitrate(50, 1920, 1080, 30) * 2);
    const k = videoBitrate(50, 1920, 1080, 60) / videoBitrate(50, 1920, 1080, 30);
    expect(k).toBeGreaterThan(1.2);
    expect(k).toBeLessThan(1.9);
  });
  it('corrects the next try by how far the last one missed', () => {
    expect(nextBitrate(4e6, 12e6, 10e6)).toBeLessThan(4e6 * (10 / 12));
    expect(nextBitrate(4e6, 5e6, 10e6)).toBeGreaterThan(7e6);
    expect(nextBitrate(4e6, 5e6, 10e6)).toBeLessThanOrEqual(8e6);
  });
  it('sets a quantizer for each quality: lower is better', () => {
    expect([40, 55, 75].map(quantizerFor)).toEqual([184, 163, 135]);
    expect(quantizerFor(1)).toBeLessThanOrEqual(235);
    expect(quantizerFor(100)).toBeGreaterThanOrEqual(90);
  });
  it('finds the quantizer for a file size from the tries so far', () => {
    expect(nextQuantizer([{ q: 160, size: 2e6 }], 1e6)).toBeGreaterThan(195); // twice too large: about 40 steps
    expect(nextQuantizer([{ q: 160, size: 2e6 }, { q: 200, size: 1.25e6 }], 1e6)).toBeGreaterThan(215); // this video shrinks more slowly
    expect(nextQuantizer([{ q: 160, size: 0.5e6 }], 1e6)).toBeLessThan(130);
    expect(nextQuantizer([{ q: 230, size: 9e6 }], 1e6)).toBe(250);
  });
  it('aims below the original, by more for a lower quality, and allows for its kind of picture', () => {
    expect(aimBelow(4e6, 'avc', 'mp4', 55)).toBeCloseTo(2.6e6, -4);
    expect(aimBelow(4e6, 'avc', 'mp4', 40)).toBeCloseTo(2e6, -4);
    expect(aimBelow(4e6, 'avc', 'mp4', 95)).toBe(4e6);
    expect(aimBelow(4e6, 'avc', 'webm', 55)).toBeCloseTo(1.56e6, -4); // WebM needs fewer bits for the same look
    expect(aimBelow(4e6, 'vp9', 'mp4', 55)).toBe(4e6); // and MP4 needs more, but never above the original
  });
  it('gives sound no more than it needs or had', () => {
    expect([40, 55, 75].map((q) => soundRateFor(q, null))).toEqual([64_000, 96_000, 128_000]);
    expect(soundRateFor(75, 60_000)).toBe(64_000);
    expect(soundRateFor(75, 20_000)).toBe(48_000);
  });
  it('makes even sizes, which H.264 needs', () => {
    expect(evenSize({ w: 1081, h: 607 })).toEqual({ w: 1080, h: 606 });
    expect(evenSize({ w: 1, h: 1 })).toEqual({ w: 2, h: 2 });
  });
});

// What the two browsers were measured to give for the built-in grey ramp and for four known colours.
const chromeRamp = [0, 3, 16, 31, 46, 61, 76, 92, 107, 126, 150, 180, 207, 224, 242, 255];
const safariRamp = [0, 17, 34, 52, 69, 86, 103, 120, 137, 154, 171, 188, 205, 222, 239, 255];
const wanted = [[200, 50, 50], [50, 160, 80], [128, 128, 128], [224, 176, 144]];

describe('HDR to standard colour', () => {
  for (const [name, ramp, given] of [
    ['a browser that converts colours but too dark (Chrome)', chromeRamp, [[146, 29, 29], [27, 117, 53], [91, 92, 92], [164, 130, 105]]],
    ['a browser that hands over the raw signal (Safari)', safariRamp, [[160, 73, 49], [91, 143, 79], [120, 120, 120], [174, 159, 132]]],
  ] as const) it(`restores known colours from ${name}`, () => {
    const fix = hdrCorrection('hlg', [...ramp]);
    given.forEach((c, i) => fix(c[0] / 255, c[1] / 255, c[2] / 255).forEach((v, j) => expect(Math.abs(v * 255 - wanted[i][j])).toBeLessThan(16)));
  });
  it('keeps greys neutral, in order and in range, up to the brightest', () => {
    for (const ramp of [chromeRamp, safariRamp]) {
      const fix = hdrCorrection('hlg', ramp);
      let last = -1;
      for (const v of ramp) {
        const [r, g, b] = fix(v / 255, v / 255, v / 255);
        expect(Math.abs(r - g) + Math.abs(b - g)).toBeLessThan(0.02);
        expect(g).toBeGreaterThanOrEqual(last);
        expect(g).toBeLessThanOrEqual(1);
        last = g;
      }
      expect(last).toBeGreaterThan(0.97);
    }
  });
});

describe('the slow encoder', () => {
  it('has a finer setting for a higher quality, within its range', () => {
    expect(av1Crf(quantizerFor(75))).toBeLessThan(av1Crf(quantizerFor(55)));
    expect(av1Crf(quantizerFor(55))).toBeLessThan(av1Crf(quantizerFor(40)));
    expect(av1Crf(250)).toBeLessThanOrEqual(63);
    expect(av1Crf(0)).toBeGreaterThanOrEqual(1);
  });
  it('works harder only on short or small videos', () => {
    expect(av1Preset(1280, 720, 600)).toBe(6);
    expect(av1Preset(1920, 1080, 1800)).toBe(8);
  });
  it('says how long is left', () => {
    expect(timeLeftText(12)).toBe('under a minute left');
    expect(timeLeftText(200)).toBe('about 3 min left');
    expect(timeLeftText(7300)).toBe('about 2 hours left');
  });
});

it('converting alone has room to keep the look of the original', () => {
  expect(roomToConvert(4e6, 'avc', 'webm')).toBe(6e6);
  expect(roomToConvert(6e6, 'vp9', 'mp4')).toBeCloseTo(15e6, -3); // H.264 needs more for the same look
});
