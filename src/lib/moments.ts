import { keptParts } from './parts';
import type { Clip } from './video';

/** Moments to take from a video, in seconds of the original, over what is kept of it: one every so many seconds, or a number spread evenly. */
export function frameTimes(clip: Clip, duration: number, how: { every: number } | { count: number }): number[] {
  const kept = keptParts(clip, duration), total = kept.reduce((n, p) => n + p.end - p.start, 0);
  const places = 'every' in how ? Array.from({ length: Math.max(1, Math.ceil(total / how.every - 1e-6)) }, (_, i) => i * how.every)
    : Array.from({ length: how.count }, (_, i) => ((i + 0.5) * total) / how.count);
  return places.map((at) => {
    for (const p of kept) { if (at < p.end - p.start) return p.start + at; at -= p.end - p.start; }
    return kept.at(-1)!.end - 0.001;
  });
}
/** A sheet of small pictures: where each goes, for a sheet about `width` wide. `label` is the height of the line under each. */
export function sheet(count: number, columns: number, shape: number, width: number, label: number) {
  const cols = Math.min(columns, count), gap = Math.round(width / 100), w = Math.floor((width - gap * (cols + 1)) / cols), h = Math.round(w / shape), rows = Math.ceil(count / cols);
  return { w, h, width, height: gap + rows * (h + label + gap), cells: Array.from({ length: count }, (_, i) => ({ x: gap + (i % cols) * (w + gap), y: gap + Math.floor(i / cols) * (h + label + gap) })) };
}
