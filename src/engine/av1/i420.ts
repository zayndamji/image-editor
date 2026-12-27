/** Frames from the browser, as the I420 bytes and colour numbers the encoder takes. */
import { frameBytes } from './plan';
import type { Av1Color } from './types';

const primaries: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const transfers: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13, linear: 8, pq: 16, hlg: 18 };
const matrices: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
/** What `rgbToI420` makes, and what Chrome's own encoders say of a drawn frame. */
const drawn: Av1Color = { primaries: 1, transfer: 1, matrix: 1, fullRange: false };
const drawnSpace: VideoColorSpaceInit = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
const said = (c: VideoColorSpace) => ({
  color: { primaries: primaries[c.primaries ?? ''] ?? 2, transfer: transfers[c.transfer ?? ''] ?? 2, matrix: matrices[c.matrix ?? ''] ?? 2, fullRange: !!c.fullRange },
  space: c.toJSON() as VideoColorSpaceInit,
});

/** BT.709 with limited range. Each chroma sample is the mean of a square of four pixels. */
export function rgbToI420(rgb: Uint8Array | Uint8ClampedArray, width: number, height: number, stride = width * 4, blueFirst = false): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(frameBytes(width, height)), cw = Math.ceil(width / 2), ch = Math.ceil(height / 2), u = width * height, v = u + cw * ch;
  const red = blueFirst ? 2 : 0, blue = 2 - red;
  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * stride, to = y * width; x < width; x++, at += 4) {
      out[to++] = (47 * rgb[at + red] + 157 * rgb[at + 1] + 16 * rgb[at + blue] + 4224) >> 8;
    }
  }
  for (let y = 0; y < ch; y++) {
    const top = 2 * y * stride, low = Math.min(2 * y + 1, height - 1) * stride;
    for (let x = 0; x < cw; x++) {
      const left = 8 * x, right = Math.min(2 * x + 1, width - 1) * 4;
      const r = rgb[top + left + red] + rgb[top + right + red] + rgb[low + left + red] + rgb[low + right + red];
      const g = rgb[top + left + 1] + rgb[top + right + 1] + rgb[low + left + 1] + rgb[low + right + 1];
      const b = rgb[top + left + blue] + rgb[top + right + blue] + rgb[low + left + blue] + rgb[low + right + blue];
      out[u + y * cw + x] = (-26 * r - 87 * g + 113 * b + 131584) >> 10;
      out[v + y * cw + x] = (112 * r - 102 * g - 10 * b + 131584) >> 10;
    }
  }
  return out;
}

/** `color` is for the encoder and `space` says the same to a decoder. */
export async function frameToI420(frame: VideoFrame, width: number, height: number): Promise<{ data: Uint8Array<ArrayBuffer>; color: Av1Color; space: VideoColorSpaceInit }> {
  const format = frame.format, cw = Math.ceil(width / 2), ch = Math.ceil(height / 2);
  if (frame.visibleRect?.width === width && frame.visibleRect.height === height) {
    if (format === 'I420' || format === 'I420A') {
      const data = new Uint8Array(frameBytes(width, height)), luma = width * height;
      const layout = [{ offset: 0, stride: width }, { offset: luma, stride: cw }, { offset: luma + cw * ch, stride: cw }];
      if (format === 'I420A') {
        // The transparency comes last and is left out.
        const all = new Uint8Array(frame.allocationSize({ layout: [...layout, { offset: data.length, stride: width }] }));
        await frame.copyTo(all, { layout: [...layout, { offset: data.length, stride: width }] });
        data.set(all.subarray(0, data.length));
      } else await frame.copyTo(data, { layout });
      return { data, ...said(frame.colorSpace) };
    }
    if (format === 'NV12') {
      const luma = width * height, both = new Uint8Array(luma + 2 * cw * ch), data = new Uint8Array(frameBytes(width, height));
      await frame.copyTo(both, { layout: [{ offset: 0, stride: width }, { offset: luma, stride: 2 * cw }] });
      data.set(both.subarray(0, luma));
      for (let i = 0; i < cw * ch; i++) { data[luma + i] = both[luma + 2 * i]; data[luma + cw * ch + i] = both[luma + 2 * i + 1]; }
      return { data, ...said(frame.colorSpace) };
    }
    if (format === 'RGBA' || format === 'RGBX' || format === 'BGRA' || format === 'BGRX') {
      const rgb = new Uint8Array(width * height * 4);
      await frame.copyTo(rgb, { layout: [{ offset: 0, stride: width * 4 }] });
      return { data: rgbToI420(rgb, width, height, width * 4, format.startsWith('BGR')), color: drawn, space: drawnSpace };
    }
  }
  // Any other kind of frame (10 bits, 4:4:4, another size) is drawn first, which the browser can always do.
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true })!;
  ctx.drawImage(frame, 0, 0, width, height);
  return { data: rgbToI420(ctx.getImageData(0, 0, width, height).data, width, height), color: drawn, space: drawnSpace };
}
