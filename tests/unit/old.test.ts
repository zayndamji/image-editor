import { describe, expect, it } from 'vitest';
import { detectFormat, isOld, isVideo } from '../../src/lib/files';
import { avcCodec, hasNal, hevcCodec, mixDown, shownSize, Timeline } from '../../src/lib/old';

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
/** A transport stream: 188 byte blocks that each begin with the same mark. */
const blocks = (size: number, at: number) => { const b = new Uint8Array(1024); for (let i = at; i < b.length; i += size) b[i] = 0x47; return b; };

describe('older video files', () => {
  it('are told apart by their first bytes', () => {
    expect(detectFormat(bytes('RIFF', [0, 0, 0, 0], 'AVI LIST'))).toBe('avi');
    expect(detectFormat(bytes([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9]))).toBe('asf');
    expect(detectFormat(bytes('FLV', [1, 5, 0, 0, 0, 9]))).toBe('flv');
    expect(detectFormat(bytes([0, 0, 1, 0xba, 0x44]))).toBe('mpg');
    expect(detectFormat(bytes([0, 0, 1, 0xb3, 0x14]))).toBe('mpg');
    expect(detectFormat(blocks(188, 0))).toBe('ts');
    expect(detectFormat(blocks(192, 4))).toBe('ts');
    expect(detectFormat(bytes('Good morning'))).toBe('other');
    expect([isOld('avi'), isOld('asf'), isOld('flv'), isOld('mpg'), isOld('ts'), isOld('mp4'), isVideo('avi')]).toEqual([true, true, true, true, true, false, false]);
  });
  it('gives pictures square pixels and even sides', () => {
    expect(shownSize(240, 240, 4 / 3)).toEqual({ w: 320, h: 240 });
    expect(shownSize(720, 576, 16 / 15)).toEqual({ w: 768, h: 576 });
    expect(shownSize(320, 240, 0.5)).toEqual({ w: 320, h: 480 });
    expect(shownSize(175, 143, 1)).toEqual({ w: 174, h: 142 });
    expect(shownSize(4000, 2000, 2)).toEqual({ w: 4096, h: 1024 });
  });
  it('fills in missing times and carries on where the file starts its clock again', () => {
    const t = new Timeline(100);
    expect(t.at('picture', 100, 0.04)).toBe(0);
    expect(t.at('picture', NaN, 0.04)).toBeCloseTo(0.04);
    // Uneven steps are kept, as some videos have them.
    expect(t.at('picture', 100.5, 0.04)).toBeCloseTo(0.5);
    expect(t.at('sound', 100, 0.5)).toBe(0);
    expect(t.at('sound', 100.5, 0.04)).toBeCloseTo(0.5);
    // Two recordings in one file: the second begins at zero again.
    expect(t.at('picture', 7, 0.04)).toBeCloseTo(0.54);
    expect(t.at('sound', 7, 0.04)).toBeCloseTo(0.54);
    expect(t.at('picture', 7.04, 0.04)).toBeCloseTo(0.58);
    expect(t.reached).toBeCloseTo(0.62);
  });
  it('never goes back or before the start', () => {
    const t = new Timeline(1);
    expect(t.at('picture', 0.9, 0.04)).toBe(0);
    expect(t.at('picture', 1.2, 0.04)).toBeCloseTo(0.2);
    expect(t.at('picture', 1.1, 0.04)).toBeNull();
  });
  it('mixes surround sound down to two channels without clipping', () => {
    const one = (v: number) => new Float32Array([v]);
    const [l, r] = mixDown([one(1), one(0), one(1), one(1), one(1), one(0)]);
    expect(l[0]).toBeCloseTo(1);
    expect(r[0]).toBeCloseTo(0.707 / 2.414, 2);
    expect(mixDown([one(0.5)])).toHaveLength(1);
  });
  it('names H.264 and HEVC the way browsers ask', () => {
    expect(avcCodec(bytes([1, 0x64, 0, 0x1f]))).toBe('avc1.64001f');
    expect(avcCodec(bytes([0, 0, 0, 1, 9, 0xf0, 0, 0, 1, 0x67, 0x42, 0xc0, 0x0d, 0]))).toBe('avc1.42c00d');
    expect(avcCodec(bytes([0, 0, 1, 0x68, 1]))).toBeNull();
    expect(hasNal(bytes([0, 0, 1, 0x67, 1]), 7)).toBe(true);
    expect(hevcCodec(bytes([1, 0x01, 0x60, 0, 0, 0, 0x90, 0, 0, 0, 0, 0, 93]))).toBe('hvc1.1.6.L93.90');
  });
});
