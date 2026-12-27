import { describe, expect, it } from 'vitest';
import { addDetails, chosen, noChoice, parseTiff, readDetails, writeExif, writes, type Exif } from '../../src/lib/exif';
import { concat, encodeIndexedPng } from '../../src/lib/png';

const text = (t: string) => ({ type: 2, count: t.length + 1, values: [], text: t });
const rational = (...values: number[]) => ({ type: 5, count: values.length / 2, values, text: '' });
const sample: Exif = {
  main: new Map([[0x10f, text('Acme')], [0x110, text('Acme Snap 3')], [0x13b, text('Ada')], [0x8298, text('2024 Ada')], [0x131, text('Editor 1.0')]]),
  exif: new Map([[0x9003, text('2024:05:31 14:03:09')], [0x829a, rational(1, 250)], [0x829d, rational(18, 10)], [0x8827, { type: 3, count: 1, values: [100], text: '' }]]),
  gps: new Map([[1, text('N')], [2, rational(37, 1, 25, 1, 3000, 100)], [3, text('W')], [4, rational(122, 1, 5, 1, 0, 1)]]),
};
const block = writeExif(sample)!;
const jpeg = () => concat([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (block.length + 8) >> 8, (block.length + 8) & 255, 69, 120, 105, 102, 0, 0]), block, new Uint8Array([0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9])]);
const bare = () => new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9]);

describe('photo details', () => {
  it('reads them in plain words', () => {
    const d = readDetails(jpeg());
    expect([d.camera, d.date, d.author, d.copyright, d.software, d.settings]).toEqual(['Acme Snap 3', '2024-05-31 14:03:09', 'Ada', '2024 Ada', 'Editor 1.0', '1/250 s, f/1.8, ISO 100']);
    expect(d.location!.lat).toBeCloseTo(37.425, 4);
    expect(d.location!.lon).toBeCloseTo(-122.0833, 3);
  });
  it('writes nothing at all unless asked, and never the location without its own tick', () => {
    const d = readDetails(jpeg());
    expect(writes(noChoice)).toBe(false);
    expect(writeExif(chosen(d, noChoice))).toBeNull();
    const all = readDetails(addDetails(bare(), 'jpeg', d, { ...noChoice, camera: true, date: true, author: true }));
    expect([all.camera, all.date, all.author, all.location, all.software]).toEqual(['Acme Snap 3', '2024-05-31 14:03:09', 'Ada', undefined, undefined]);
    expect(readDetails(addDetails(bare(), 'jpeg', d, { ...noChoice, location: true })).location!.lat).toBeCloseTo(37.425, 4);
  });
  it('writes a changed date, author, copyright and DPI', () => {
    const d = readDetails(jpeg()), choice = { ...noChoice, newDate: '2020-01-02 03:04:05', newAuthor: 'Grace Hopper', newCopyright: '© Grace', dpi: 300 };
    for (const [file, format] of [[bare(), 'jpeg'], [encodeIndexedPng(1, 1, new Uint8Array([0, 0, 0, 255]), new Uint8Array(1)), 'png']] as const) {
      const out = readDetails(addDetails(file, format, d, choice));
      expect([out.date, out.author, out.copyright, out.dpi, out.camera], format).toEqual(['2020-01-02 03:04:05', 'Grace Hopper', '© Grace', 300, undefined]);
    }
  });
  it('gives a plain WebP the header that can hold them', () => {
    // RIFF, then a lossless picture of 3 × 2 pixels.
    const webp = new Uint8Array([82, 73, 70, 70, 18, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 76, 5, 0, 0, 0, 0x2f, 2, 0x40, 0, 0, 0]);
    const out = addDetails(webp, 'webp', readDetails(jpeg()), { ...noChoice, author: true });
    expect(String.fromCharCode(...out.subarray(12, 16))).toBe('VP8X');
    expect([out[20], out[24], out[27]]).toEqual([8, 2, 1]);
    expect(new DataView(out.buffer).getUint32(4, true)).toBe(out.length - 8);
    expect(readDetails(out).author).toBe('Ada');
  });
  it('gets through cut off and nonsense blocks', () => {
    const whole = jpeg();
    for (let n = 0; n < whole.length; n += 3) expect(() => readDetails(whole.subarray(0, n))).not.toThrow();
    const junk = block.slice();
    junk.fill(0xff, 8);
    expect(() => parseTiff(junk)).not.toThrow();
  });
});
