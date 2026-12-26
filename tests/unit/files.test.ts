import { describe, expect, it } from 'vitest';
import { detectFormat, fileSize, isSound, isVideo, outputName, savedText, uniqueNames } from '../../src/lib/files';
import { stripMetadata } from '../../src/lib/metadata';
import { encodeIndexedPng, pngChunks } from '../../src/lib/png';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const has = (data: Uint8Array, text: string) => String.fromCharCode(...data).includes(text);

describe('files', () => {
  it('detects formats from content, not the name', () => {
    expect(detectFormat(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(detectFormat(bytes([0x89], 'PNG', [13, 10, 26, 10]))).toBe('png');
    expect(detectFormat(bytes('RIFF', [0, 0, 0, 0], 'WEBP'))).toBe('webp');
    expect(detectFormat(bytes([0, 0, 0, 28], 'ftypavif'))).toBe('avif');
    expect(detectFormat(bytes([0, 0, 0, 28], 'ftypheic'))).toBe('heic');
    expect(detectFormat(bytes('<?xml version="1.0"?><svg xmlns=""'))).toBe('svg');
    expect(detectFormat(bytes('hello'))).toBe('other');
  });
  it('detects sounds', () => {
    expect(detectFormat(bytes('ID3', [3, 0]))).toBe('mp3');
    expect(detectFormat(bytes([0xff, 0xfb, 0x90, 0]))).toBe('mp3');
    expect(detectFormat(bytes([0xff, 0xf1, 0x50, 0x80]))).toBe('aac');
    expect(detectFormat(bytes('RIFF', [0, 0, 0, 0], 'WAVE'))).toBe('wav');
    expect(detectFormat(bytes('fLaC'))).toBe('flac');
    expect(detectFormat(bytes('OggS'))).toBe('ogg');
    expect(detectFormat(bytes([0, 0, 0, 28], 'ftypM4A '))).toBe('m4a');
    expect(detectFormat(bytes([0xff, 0xfe, 0x68, 0]))).toBe('other'); // UTF-16 text
    expect([isSound('mp3'), isSound('mp4'), isVideo('mp4'), isVideo('m4a')]).toEqual([true, false, true, false]);
  });
  it('names outputs', () => {
    expect(outputName('song.flac', 'ogg')).toBe('song.ogg');

    expect(outputName('photo.HEIC', 'jpeg')).toBe('photo.jpg');
    expect(outputName('photo.jpg', 'jpeg')).toBe('photo-edited.jpg');
    expect(outputName('my.trip.png', 'webp')).toBe('my.trip.webp');
    expect(uniqueNames(['a.jpg', 'a.jpg', 'A.jpg'])).toEqual(['a.jpg', 'a-2.jpg', 'A-3.jpg']);
  });
  it('writes sizes', () => {
    expect(fileSize(900)).toBe('900 B');
    expect(fileSize(12_345)).toBe('12.3 KB');
    expect(fileSize(812_000)).toBe('812 KB');
    expect(fileSize(4_230_000)).toBe('4.23 MB');
    expect(savedText(1000, 200)).toBe('80% smaller');
    expect(savedText(1000, 1500)).toBe('50% larger');
    expect(savedText(1000, 1000)).toBe('Same size');
  });
});

describe('stripMetadata', () => {
  const segment = (marker: number, body: Uint8Array) =>
    [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  const exif = (orientation: number) =>
    bytes('Exif', [0, 0], 'MM', [0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0], 'GPSDATA');
  const jpeg = (o: number) => new Uint8Array([
    0xff, 0xd8, ...segment(0xe1, exif(o)), ...segment(0xe2, bytes('ICC_PROFILE')), ...segment(0xfe, bytes('comment')),
    ...segment(0xda, bytes([1])), 1, 2, 3, 0xff, 0xd9]);

  it('removes EXIF and comments from a JPEG but keeps colour and pixels', () => {
    const out = stripMetadata(jpeg(1), 'jpeg');
    expect(has(out, 'GPSDATA')).toBe(false);
    expect(has(out, 'comment')).toBe(false);
    expect(has(out, 'ICC_PROFILE')).toBe(true);
    expect([...out.slice(-5)]).toEqual([1, 2, 3, 0xff, 0xd9]);
    expect(has(out, 'Exif')).toBe(false);
  });
  it('keeps the orientation when the photo needs it', () => {
    const out = stripMetadata(jpeg(6), 'jpeg');
    expect(has(out, 'GPSDATA')).toBe(false);
    expect(has(out, 'Exif')).toBe(true);
    expect(stripMetadata(out, 'jpeg')).toEqual(out);
  });
  it('removes text from a PNG', () => {
    const png = encodeIndexedPng(1, 1, new Uint8Array([0, 0, 0, 255]), new Uint8Array([0]));
    const text = new Uint8Array([0, 0, 0, 6, ...bytes('tEXtsecret'), 0, 0, 0, 0]);
    const at = pngChunks(png)[0].end;
    const dirty = new Uint8Array([...png.slice(0, at), ...text, ...png.slice(at)]);
    expect(stripMetadata(dirty, 'png')).toEqual(png);
  });
  it('removes EXIF from a WebP and clears its flag', () => {
    const chunk = (id: string, body: number[]) => [...bytes(id), body.length, 0, 0, 0, ...body];
    const body = [...bytes('WEBP'), ...chunk('VP8X', [0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...chunk('VP8 ', [1, 2]), ...chunk('EXIF', [7, 7])];
    const out = stripMetadata(new Uint8Array([...bytes('RIFF'), body.length, 0, 0, 0, ...body]), 'webp');
    expect(has(out, 'EXIF')).toBe(false);
    expect(out[20]).toBe(0);
    expect(out[4]).toBe(out.length - 8);
  });
  it('returns damaged files unchanged', () => {
    const bad = bytes([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1]);
    expect(stripMetadata(bad, 'jpeg')).toEqual(bad);
  });
});
