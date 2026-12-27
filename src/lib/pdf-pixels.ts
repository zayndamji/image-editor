/** Undoes the PNG row filters a PDF picture may be stored with. Each row starts with the filter used on it. */
export function unfilter(data: Uint8Array, rowBytes: number, pixelBytes: number): Uint8Array<ArrayBuffer> {
  const rows = Math.floor(data.length / (rowBytes + 1)), out = new Uint8Array(rows * rowBytes);
  for (let y = 0; y < rows; y++) {
    const kind = data[y * (rowBytes + 1)], from = y * (rowBytes + 1) + 1, at = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= pixelBytes ? out[at + x - pixelBytes] : 0, up = y ? out[at - rowBytes + x] : 0;
      let guess = 0;
      if (kind === 1) guess = left;
      else if (kind === 2) guess = up;
      else if (kind === 3) guess = (left + up) >> 1;
      else if (kind === 4) {
        const corner = y && x >= pixelBytes ? out[at - rowBytes + x - pixelBytes] : 0, p = left + up - corner;
        const a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[at + x] = data[from + x] + guess;
    }
  }
  return out;
}
