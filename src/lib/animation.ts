import type { FrameRef } from './doc';

export interface Raw { data: Uint8ClampedArray; delay: number }

/** The frames to play, in order: those listed, or else all `count` frames of the file. Frames the file doesn't have are left out. */
export function listOf(list: FrameRef[] | null | undefined, count: number): FrameRef[] {
  const kept = list?.filter((f) => typeof f.at !== 'number' || (f.at >= 0 && f.at < count));
  return kept?.length ? kept : Array.from({ length: count }, (_, at) => ({ at }));
}
export const removeFrame = (list: FrameRef[], index: number) => (list.length < 2 ? list : list.filter((_, i) => i !== index));
export function moveFrame(list: FrameRef[], index: number, by: number): FrameRef[] {
  const to = index + by;
  if (to < 0 || to >= list.length || index < 0 || index >= list.length) return list;
  const next = list.slice();
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}
/** An index of -1 sets every frame. */
export const setDelay = (list: FrameRef[], index: number, delay: number) => list.map((f, i) => (index < 0 || i === index ? { ...f, delay } : f));
export const insertFrames = (list: FrameRef[], after: number, add: FrameRef[]) => [...list.slice(0, after + 1), ...add, ...list.slice(after + 1)];

const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);
/** Frames that look exactly like the one before become part of it, which lasts as long as both did. */
export function mergeRepeats<T extends Raw>(frames: T[]): T[] {
  const out: T[] = [];
  for (const f of frames) {
    const last = out.at(-1);
    if (last && same(last.data, f.data)) out[out.length - 1] = { ...last, delay: last.delay + f.delay };
    else out.push(f);
  }
  return out;
}

export interface Rect { x: number; y: number; w: number; h: number }
/** The smallest box holding every changed pixel, starting at even numbers as animated WebP needs, or null when nothing changed. */
export function changedRect(before: Uint8ClampedArray, now: Uint8ClampedArray, width: number, height: number): Rect | null {
  const a = new Uint32Array(before.buffer, before.byteOffset, width * height), b = new Uint32Array(now.buffer, now.byteOffset, width * height);
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (a[y * width + x] === b[y * width + x]) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    bottom = y;
  }
  if (right < 0) return null;
  const x = left & ~1, y = top & ~1;
  return { x, y, w: right - x + 1, h: bottom - y + 1 };
}

export function crop(data: Uint8ClampedArray, width: number, { x, y, w, h }: Rect): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) out.set(data.subarray(((y + row) * width + x) * 4, ((y + row) * width + x + w) * 4), row * w * 4);
  return out;
}
