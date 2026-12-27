import { clipRange, type Clip } from './video';

// A video split into parts, some of which are left out. Times are seconds of the original.

/** Parts follow each other without gaps, from the start of the video to its end. An empty list means it isn't split. */
export interface VideoPart { from: number; to: number; keep: boolean }
const least = 0.1, whole = (duration: number): VideoPart[] => [{ from: 0, to: duration, keep: true }];

/** Splits the part at a time into two that are both kept, or both left out. Too close to another split, nothing changes. */
export function splitAt(parts: VideoPart[], duration: number, time: number): VideoPart[] {
  const list = parts.length ? parts : whole(duration), i = list.findIndex((p) => time - p.from >= least && p.to - time >= least);
  return i < 0 ? parts : [...list.slice(0, i), { ...list[i], to: time }, { ...list[i], from: time }, ...list.slice(i + 1)];
}
export const equalParts = (duration: number, count: number): VideoPart[] =>
  Array.from({ length: count }, (_, i) => ({ from: (duration * i) / count, to: (duration * (i + 1)) / count, keep: true }));

/** Keeps a part or leaves it out. The last one that is kept always stays. */
export function setKept(parts: VideoPart[], index: number, keep: boolean): VideoPart[] {
  const next = parts.map((p, i) => (i === index ? { ...p, keep } : p));
  return next.some((p) => p.keep) ? next : parts;
}
/** Moves where a part begins, up to the parts next to it. */
export function moveSplit(parts: VideoPart[], index: number, time: number): VideoPart[] {
  if (index < 1 || index >= parts.length) return parts;
  const at = Math.min(parts[index].to - least, Math.max(parts[index - 1].from + least, time));
  return parts.map((p, i) => (i === index - 1 ? { ...p, to: at } : i === index ? { ...p, from: at } : p));
}
/** Joins a part to the one before it, which decides whether it is kept. */
export function joinPart(parts: VideoPart[], index: number): VideoPart[] {
  if (index < 1 || index >= parts.length) return parts;
  const next = parts.flatMap((p, i) => (i === index ? [] : i === index - 1 ? [{ ...p, to: parts[index].to }] : [p]));
  return next.length === 1 ? [] : next.some((p) => p.keep) ? next : next.map((p) => ({ ...p, keep: true }));
}

/** What is left of a video, in order. Kept parts that touch count as one, unless they are to be `apart`. */
export function keptParts(clip: Clip, duration: number, apart = false): { start: number; end: number }[] {
  const { start, end } = clipRange(clip, duration), out: { start: number; end: number }[] = [];
  for (const p of clip.parts) {
    const from = Math.max(start, p.from), to = Math.min(end, p.to), last = out.at(-1);
    if (!p.keep || to - from < 0.001) continue;
    if (!apart && last && Math.abs(last.end - from) < 0.001) last.end = to; else out.push({ start: from, end: to });
  }
  return out.length ? out : [{ start, end }];
}
/** How long the result is, at its speed. */
export const keptSeconds = (clip: Clip, duration: number) => keptParts(clip, duration).reduce((n, p) => n + p.end - p.start, 0) / (clip.speed / 100);
/** Where a moment of the original is in the result. One that is left out counts as the cut. */
export const outputTime = (clip: Clip, duration: number, time: number) =>
  keptParts(clip, duration).reduce((n, p) => n + Math.max(0, Math.min(p.end, time) - p.start), 0) / (clip.speed / 100);
