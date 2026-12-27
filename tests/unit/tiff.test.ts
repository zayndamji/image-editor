import { describe, expect, it } from 'vitest';
import { unzlibSync } from 'fflate';
import { noChoice, parseTiff, readDetails, addDetails } from '../../src/lib/exif';
import { encodeTiff } from '../../src/lib/tiff-write';

const tags = (tiff: Uint8Array) => parseTiff(tiff).main;
const pixels = (tiff: Uint8Array) => {
  const t = tags(tiff), at = t.get(273)!.values[0], data = unzlibSync(tiff.subarray(at, at + t.get(279)!.values[0]));
  const step = t.get(277)!.values[0], line = t.get(256)!.values[0] * step;
  for (let y = 0; y < t.get(257)!.values[0]; y++) for (let i = step; i < line; i++) data[y * line + i] += data[y * line + i - step];
  return data;
};

describe('TIFF', () => {
  const solid = new Uint8ClampedArray([1, 2, 3, 255, 200, 100, 0, 255, 9, 9, 9, 255, 0, 0, 0, 255]);
  it('writes 8-bit RGB with lossless compression', () => {
    const out = encodeTiff(solid, 2, 2), t = tags(out);
    expect(String.fromCharCode(...out.subarray(0, 2))).toBe('MM');
    expect([t.get(256)!.values[0], t.get(257)!.values[0], t.get(258)!.values, t.get(259)!.values[0], t.get(277)!.values[0]]).toEqual([2, 2, [8, 8, 8], 8, 3]);
    expect([...pixels(out)]).toEqual([1, 2, 3, 200, 100, 0, 9, 9, 9, 0, 0, 0]);
  });
  it('keeps transparency as a fourth sample', () => {
    const data = solid.slice();
    data[3] = 7;
    const out = encodeTiff(data, 2, 2);
    expect([tags(out).get(277)!.values[0], tags(out).get(338)!.values[0]]).toEqual([4, 2]);
    expect([...pixels(out)]).toEqual([...data]);
  });
  it('takes chosen details and DPI without changing a pixel', () => {
    const from = readDetails(new Uint8Array());
    const out = addDetails(encodeTiff(solid, 2, 2), 'tiff', from, { ...noChoice, newAuthor: 'Ada', dpi: 300 });
    expect([readDetails(out).author, tags(out).get(282)!.values]).toEqual(['Ada', [300, 1]]);
    expect(pixels(out)).toEqual(pixels(encodeTiff(solid, 2, 2)));
  });
});
