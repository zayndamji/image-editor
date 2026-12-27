import { GIFEncoder } from 'gifenc';
import { quantize } from './quantize';

export interface GifFrame { data: Uint8ClampedArray; delay: number }

/** `loops` is how many times it plays, or 0 for without end. */
export interface GifOptions { colors: number; dither?: boolean; loops?: number }
/** Changes the frames' pixels while working. Delays are in milliseconds. */
export function encodeGif(frames: GifFrame[], w: number, h: number, { colors, dither = true, loops = 0 }: GifOptions, progress?: (share: number) => void): Uint8Array<ArrayBuffer> {
  const gif = GIFEncoder();
  let clear = false; // GIF pixels are either solid or clear
  for (const { data } of frames) for (let i = 3; i < data.length; i += 4) {
    data[i] = data[i] < 128 ? 0 : 255;
    if (!data[i]) clear = true;
  }
  let before: Uint32Array | null = null;
  let written = 0;
  for (const { data, delay } of frames) {
    const now = new Uint32Array(data.slice().buffer);
    // When nothing is transparent, pixels that didn't change are left out, so the last frame shows through.
    if (before && !clear) for (let i = 0; i < now.length; i++) if (now[i] === before[i]) data[i * 4 + 3] = 0;
    const { palette, indices } = quantize(data, w, h, Math.max(2, clear ? colors - 1 : colors), dither ? undefined : 0), list: number[][] = [];
    let hole = -1;
    for (let i = 0; i < palette.length; i += 4) {
      if (palette[i + 3] === 0) hole = i / 4;
      list.push([palette[i], palette[i + 1], palette[i + 2]]);
    }
    // Some readers clear to a solid color unless every frame names a clear one, so a solid frame names a spare one.
    if (clear && hole < 0 && list.length < 256) { hole = list.length; list.push([0, 0, 0]); }
    while (list.length < 2) list.push([0, 0, 0]);
    gif.writeFrame(indices, w, h, {
      palette: list, delay, transparent: hole >= 0, transparentIndex: Math.max(0, hole),
      dispose: frames.length === 1 ? -1 : clear ? 2 : 1, repeat: frames.length > 1 && loops !== 1 ? (loops ? loops - 1 : 0) : -1, // the file counts repeats after the first time
    });
    before = now;
    progress?.(++written / frames.length);
  }
  gif.finish();
  return gif.bytes();
}
