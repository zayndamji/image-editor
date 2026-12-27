/** Sizes on a PDF page are in points, 72 to the inch. */
export type PageSize = 'a4' | 'letter' | 'image';
export const pageSizes = { a4: [595.28, 841.89], letter: [612, 792] } as const;
export const margins = { None: 0, Narrow: 18, Normal: 36, Wide: 72 } as const;

/** Where a picture goes: the page's size, and the picture's rectangle measured from the bottom left. */
export function imagePage(image: { width: number; height: number }, options: { size: PageSize; margin: number }) {
  const { size, margin } = options;
  if (size === 'image') {
    // Pictures are read at 96 pixels to the inch, as screens show them.
    const w = image.width * 0.75, h = image.height * 0.75;
    return { width: w + margin * 2, height: h + margin * 2, x: margin, y: margin, w, h };
  }
  const [short, long] = pageSizes[size], wide = image.width > image.height;
  const width = wide ? long : short, height = wide ? short : long;
  const scale = Math.min((width - margin * 2) / image.width, (height - margin * 2) / image.height);
  const w = image.width * scale, h = image.height * scale;
  return { width, height, x: (width - w) / 2, y: (height - h) / 2, w, h };
}

/** The EXIF orientation of a JPEG, 1 to 8. */
export function exifTurn(b: Uint8Array): number {
  for (let at = 2; at + 4 <= b.length && b[at] === 0xff;) {
    const kind = b[at + 1], length = (b[at + 2] << 8) | b[at + 3];
    if (kind === 0xda || length < 2) break;
    if (kind === 0xe1 && String.fromCharCode(...b.subarray(at + 4, at + 8)) === 'Exif') {
      const tiff = at + 10, little = b[tiff] === 0x49;
      const short = (i: number) => (little ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
      const long = (i: number) => (little ? short(i) + short(i + 2) * 65536 : short(i) * 65536 + short(i + 2));
      const dir = tiff + long(tiff + 4);
      for (let n = 0; n < short(dir); n++) {
        const entry = dir + 2 + n * 12;
        if (short(entry) === 0x0112) { const turn = short(entry + 8); return turn >= 1 && turn <= 8 ? turn : 1; }
      }
      break;
    }
    at += 2 + length;
  }
  return 1;
}

/**
 * The matrix that draws a stored picture in a rectangle, turned as its EXIF orientation says.
 * A PDF picture fills the unit square, and the matrix is [a b c d e f] as PDF writes it.
 */
export function placeTurned(turn: number, x: number, y: number, w: number, h: number): [number, number, number, number, number, number] {
  const [a, b, c, d, e, f] = [[1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, 1, 0], [-1, 0, 0, -1, 1, 1], [1, 0, 0, -1, 0, 1],
    [0, -1, -1, 0, 1, 1], [0, -1, 1, 0, 0, 1], [0, 1, 1, 0, 0, 0], [0, 1, -1, 0, 1, 0]][turn - 1] ?? [1, 0, 0, 1, 0, 0];
  return [a * w, b * h, c * w, d * h, e * w + x, f * h + y];
}
