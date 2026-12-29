import { repaints, type Doc } from './doc';
import { keptParts } from './parts';

/** Whether a video saved without choosing a format stays the kind of file it was. Otherwise it is made again, as an MP4. */
export function keepsKind(doc: Doc, duration: number): boolean {
  const c = doc.clip, trimmed = c.start > 0 || (c.end !== null && c.end < duration);
  if (repaints(doc) || c.speed !== 100 || c.direction !== 'forwards' || c.times !== 1 || c.holds.length || c.fadeIn || c.fadeOut || keptParts(c, duration).length !== 1) return false;
  return !trimmed || (c.fast && !doc.music.length);
}
