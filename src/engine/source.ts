import type { Doc } from '../lib/doc';
import { mimeType, type Format, type Output } from '../lib/files';
import type { Still } from './protocol';
import type { Upscaled } from './upscale';

/** An opened image. `source` is a file the browser can decode, and `frames` is above 1 for an animation. */
export interface Source {
  source: Blob; format: Format; w: number; h: number; frames: number;
  /** The upscaled picture these edits ask for, if it is made. */
  upscaled?(doc: Doc): Upscaled | null;
  /** The same, making it first if needed. Null when these edits don't ask for one. */
  upscale?(doc: Doc): Promise<Upscaled | null>;
}

const canAnimate = (f: Format) => f === 'gif' || f === 'webp' || f === 'png' || f === 'avif';

async function decoder(source: Blob, format: Format) {
  const d = new ImageDecoder({ data: await source.arrayBuffer(), type: mimeType(format as Output) });
  await d.completed;
  await d.tracks.ready;
  return d;
}

export async function countFrames(source: Blob, format: Format): Promise<number> {
  if (!canAnimate(format) || typeof ImageDecoder === 'undefined') return 1;
  try {
    const d = await decoder(source, format), n = d.tracks.selectedTrack?.frameCount ?? 1;
    d.close();
    return n;
  } catch { return 1; }
}

async function decodeFrames(s: Source, list: number[]): Promise<Still[]> {
  const d = await decoder(s.source, s.format), out: Still[] = [];
  try {
    for (const frameIndex of list) {
      const { image } = await d.decode({ frameIndex });
      out.push({ bitmap: await createImageBitmap(image), delay: (image.duration ?? 100_000) / 1000 });
      image.close();
    }
  } finally { d.close(); }
  return out;
}

/** The picture being edited: the chosen frame, the upscaled part if given, or the whole image. */
export async function still(s: Source, frame: number, up: Upscaled | null = null): Promise<Still> {
  if (up) return { bitmap: await createImageBitmap(up.pixels), delay: 0, place: { x: up.rect.x, y: up.rect.y, scale: up.scale, w: s.w, h: s.h } };
  return s.frames > 1 && frame > 0 ? { ...(await decodeFrames(s, [Math.min(frame, s.frames - 1)]))[0], delay: 0 } : { bitmap: await createImageBitmap(s.source), delay: 0 };
}
/** The picture for a file, upscaled first when the edits ask for it. */
export const finished = async (s: Source, doc: Doc) => still(s, doc.animation.frame, await s.upscale?.(doc));

/** What goes into the output: every frame for a GIF, otherwise one. */
export async function stills(s: Source, to: Output, doc: Doc): Promise<Still[]> {
  if (to !== 'gif' || s.frames < 2) return [await finished(s, doc)];
  if (s.w * s.h * s.frames > 4e8) throw new Error('This animation is too long or too large to edit here. Save a single frame in another format instead.');
  const list = Array.from({ length: s.frames }, (_, i) => i), made = await decodeFrames(s, doc.animation.reverse ? list.reverse() : list);
  return made.map((f) => ({ ...f, delay: Math.max(20, (f.delay * 100) / doc.animation.speed) }));
}
