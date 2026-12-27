// 8-bit TIFF, RGB or with transparency, compressed without loss (Deflate, each pixel stored as its difference from the one before).
import { zlibSync } from 'fflate';
import { concat } from './png';
import { parseTiff, writeExif, type Entry, type Exif } from './exif';

const entry = (type: number, ...values: number[]): Entry => ({ type, count: type === 5 ? values.length / 2 : values.length, values, text: '' });
const short = (...v: number[]) => entry(3, ...v), long = (v: number) => entry(4, v);

/** A header and tags, with the picture data after them. */
function withStrip(tags: Exif, data: Uint8Array) {
  tags.main.set(273, long(0));
  tags.main.set(279, long(data.length));
  tags.main.set(273, long(writeExif(tags)!.length)); // the same size whatever the number is
  return concat([writeExif(tags)!, data]);
}

export function encodeTiff(data: Uint8ClampedArray, width: number, height: number): Uint8Array<ArrayBuffer> {
  let alpha = false;
  for (let i = 3; !alpha && i < data.length; i += 4) if (data[i] < 255) alpha = true;
  const step = alpha ? 4 : 3, line = width * step, rows = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (y * width + x) * 4, to = y * line + x * step;
    for (let c = 0; c < step; c++) rows[to + c] = data[from + c] - (x ? data[from - 4 + c] : 0);
  }
  const main = new Map<number, Entry>([[256, long(width)], [257, long(height)], [258, short(...Array(step).fill(8))], [259, short(8)], [262, short(2)], [277, short(step)], [278, long(height)],
    [282, entry(5, 72, 1)], [283, entry(5, 72, 1)], [284, short(1)], [296, short(2)], [317, short(2)], ...(alpha ? [[338, short(2)] as [number, Entry]] : [])]);
  return withStrip({ main, exif: new Map(), gps: new Map() }, zlibSync(rows, { level: rows.length > 2e7 ? 4 : 6 }));
}

/** The same picture with more tags, such as an author or DPI. Only for files that `encodeTiff` made. */
export function tiffWith(file: Uint8Array, more: Exif): Uint8Array<ArrayBuffer> {
  const had = parseTiff(file), at = had.main.get(273)!.values[0], data = file.subarray(at, at + had.main.get(279)!.values[0]);
  return withStrip({ main: new Map([...had.main, ...more.main]), exif: more.exif, gps: more.gps }, data);
}
