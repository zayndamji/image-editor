import { keptParts } from './parts';
import type { Clip } from './video';

// What a video plays, in order: its kept parts, forwards or backwards, once or more, with frames that stand still.
// The file, the preview and every length are worked out from this one list.

/** A stretch of the original, in its seconds. With `hold`, one frame that stays for that many seconds of the result. */
export interface Step { start: number; end: number; backwards: boolean; hold: number | null }

export function playlist(clip: Clip, duration: number): Step[] {
  const forwards: Step[] = [];
  for (const { start, end } of keptParts(clip, duration)) {
    let from = start;
    for (const { at, seconds } of [...clip.holds].sort((a, b) => a.at - b.at)) {
      if (at < start || at >= end) continue;
      if (at > from) forwards.push({ start: from, end: at, backwards: false, hold: null });
      forwards.push({ start: at, end: at, backwards: false, hold: seconds });
      from = at;
    }
    if (end > from) forwards.push({ start: from, end, backwards: false, hold: null });
  }
  const back = () => forwards.toReversed().map((s) => ({ ...s, backwards: s.hold === null }));
  const once = clip.direction === 'backwards' ? back() : clip.direction === 'both' ? [...forwards, ...back()] : forwards;
  return Array.from({ length: clip.times }, () => once).flat();
}
/** How long a step takes in the result. */
export const stepSeconds = (s: Step, speed: number) => s.hold ?? (s.end - s.start) / (speed / 100);
export const resultSeconds = (clip: Clip, duration: number) => playlist(clip, duration).reduce((n, s) => n + stepSeconds(s, clip.speed), 0);

/** The step that plays at a moment of the result, and its moment in the original. */
export function placeAt(steps: Step[], speed: number, time: number): { step: number; time: number } {
  for (const [step, s] of steps.entries()) {
    const length = stepSeconds(s, speed), last = step === steps.length - 1;
    if (time < length || last) {
      const into = s.hold === null ? Math.min(time, length) * (speed / 100) : 0;
      return { step, time: s.backwards ? s.end - into : s.start + into };
    }
    time -= length;
  }
  return { step: 0, time: 0 };
}
/** Where a moment of the original first comes in the result. One that is left out counts as the cut. */
export function outputTime(clip: Clip, duration: number, time: number): number {
  const steps = playlist(clip, duration), speed = clip.speed / 100;
  let before = 0;
  for (const s of steps) {
    if (s.hold === null && time >= s.start && time < s.end) return before + (s.backwards ? s.end - time : time - s.start) / speed;
    if (clip.direction !== 'backwards' && time < s.start) return before;
    before += stepSeconds(s, clip.speed);
  }
  return before;
}
/** How dark a fade makes a moment of the result, from 0 to 1. Sound gets quieter by the same share. */
export function shade({ fadeIn, fadeOut }: Pick<Clip, 'fadeIn' | 'fadeOut'>, time: number, total: number) {
  const light = Math.min(fadeIn ? time / fadeIn : 1, fadeOut ? (total - time) / fadeOut : 1);
  return 1 - Math.min(1, Math.max(0, light));
}
