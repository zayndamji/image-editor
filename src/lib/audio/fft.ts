/** Turns samples into the strength of each frequency and back, in place. The length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array, back = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = ((back ? 2 : -2) * Math.PI) / size, stepRe = Math.cos(angle), stepIm = Math.sin(angle), half = size / 2;
    for (let from = 0; from < n; from += size) {
      for (let i = 0, wr = 1, wi = 0; i < half; i++) {
        const a = from + i, b = a + half, r = re[b] * wr - im[b] * wi, q = re[b] * wi + im[b] * wr;
        re[b] = re[a] - r; im[b] = im[a] - q; re[a] += r; im[a] += q;
        const next = wr * stepRe - wi * stepIm;
        wi = wr * stepIm + wi * stepRe;
        wr = next;
      }
    }
  }
  if (back) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
