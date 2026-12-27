// Lanczos-3 resize. Written here because browsers differ in how well they shrink images.

function weights(from: number, to: number) {
  const scale = from / to, reach = 3 * Math.max(1, scale);
  const starts = new Int32Array(to), lists: Float32Array[] = [];
  for (let i = 0; i < to; i++) {
    const centre = (i + 0.5) * scale - 0.5;
    const first = Math.max(0, Math.ceil(centre - reach)), last = Math.min(from - 1, Math.floor(centre + reach));
    const list = new Float32Array(last - first + 1);
    let sum = 0;
    for (let j = first; j <= last; j++) {
      const x = ((j - centre) / Math.max(1, scale)) * Math.PI;
      const v = x === 0 ? 1 : Math.abs(x) >= 3 * Math.PI ? 0 : (3 * Math.sin(x) * Math.sin(x / 3)) / (x * x);
      list[j - first] = v;
      sum += v;
    }
    for (let j = 0; j < list.length; j++) list[j] /= sum;
    starts[i] = first;
    lists.push(list);
  }
  return { starts, lists };
}

export function resample(src: Uint8ClampedArray, w: number, h: number, W: number, H: number): Uint8ClampedArray {
  const across = weights(w, W), down = weights(h, H);
  const mid = new Float32Array(W * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < W; x++) {
      const list = across.lists[x];
      let r = 0, g = 0, b = 0, a = 0, p = (y * w + across.starts[x]) * 4;
      for (let j = 0; j < list.length; j++, p += 4) {
        const alpha = src[p + 3] * list[j]; // weigh colour by opacity, so hidden colours don't bleed in
        r += src[p] * alpha; g += src[p + 1] * alpha; b += src[p + 2] * alpha; a += alpha;
      }
      const o = (y * W + x) * 4;
      mid[o] = r; mid[o + 1] = g; mid[o + 2] = b; mid[o + 3] = a;
    }
  }
  const out = new Uint8ClampedArray(W * H * 4), row = new Float32Array(W * 4);
  for (let y = 0; y < H; y++) {
    const list = down.lists[y];
    row.fill(0);
    for (let j = 0; j < list.length; j++) {
      const k = list[j], p = (down.starts[y] + j) * W * 4;
      for (let i = 0; i < row.length; i++) row[i] += mid[p + i] * k;
    }
    for (let i = 0, o = y * W * 4; i < row.length; i += 4, o += 4) {
      const a = row[i + 3];
      if (a <= 0) continue;
      out[o] = row[i] / a; out[o + 1] = row[i + 1] / a; out[o + 2] = row[i + 2] / a; out[o + 3] = a;
    }
  }
  return out;
}

/** Takes the nearest pixel, so pixel art stays crisp and no new colors appear. */
export function nearest(src: Uint8ClampedArray, w: number, h: number, W: number, H: number): Uint8ClampedArray {
  const from = new Uint32Array(src.buffer, src.byteOffset, w * h), out = new Uint8ClampedArray(W * H * 4), to = new Uint32Array(out.buffer);
  for (let y = 0; y < H; y++) {
    const row = Math.min(h - 1, Math.floor(((y + 0.5) * h) / H)) * w;
    for (let x = 0; x < W; x++) to[y * W + x] = from[row + Math.min(w - 1, Math.floor(((x + 0.5) * w) / W))];
  }
  return out;
}
