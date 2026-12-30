import { listOf } from '../lib/animation';
import type { Doc, FrameRef, Picture } from '../lib/doc';
import { mimeType, type Format, type Output } from '../lib/files';
import type { Still } from './protocol';
import type { Upscaled } from './upscale';

/** An opened image. `source` is a file the browser can decode, and `frames` is above 1 for an animation. */
export interface Source {
  source: Blob; format: Format; w: number; h: number; frames: number;
  /** The file as it was opened, when `source` was made from it. */
  original?: Blob;
  /** The upscaled picture these edits ask for, if it is made. */
  upscaled?(doc: Doc): Upscaled | null;
  /** The same, making it first if needed. Null when these edits don't ask for one. */
  upscale?(doc: Doc): Promise<Upscaled | null>;
}

const canAnimate = (f: Format) => f === 'gif' || f === 'webp' || f === 'png' || f === 'avif';
/** Output formats that hold an animation. PNG becomes APNG. */
export const keepsAnimation = (to: Output) => to === 'gif' || to === 'webp' || to === 'png';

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

const tooLong = 'This animation is too long or too large to edit here. Save a single frame in another format instead.';
const delayOf = (image: VideoFrame) => (image.duration ?? 100_000) / 1000;

/** The time of each frame in ms, how many times it plays (0 without end), and a small copy of each. */
export async function timing(source: Blob, format: Format, count: number, side = 96) {
  if (count < 2) return { delays: [100], loops: 0, small: [await createImageBitmap(source)] };
  const d = await decoder(source, format), delays: number[] = [], small: ImageBitmap[] = [];
  try {
    const times = d.tracks.selectedTrack!.repetitionCount;
    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      const { image } = await d.decode({ frameIndex }), k = Math.min(1, side / Math.max(image.displayWidth, image.displayHeight));
      delays.push(delayOf(image));
      small.push(await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(image.displayWidth * k)), resizeHeight: Math.max(1, Math.round(image.displayHeight * k)) }));
      image.close();
    }
    return { delays, small, loops: times === Infinity ? 0 : times + 1 };
  } catch (e) {
    for (const b of small) b.close();
    throw new Error('Not every frame of this animation can be read. The file may be damaged.', { cause: e });
  } finally { d.close(); }
}

export async function playCount(s: Source): Promise<number> {
  if (s.frames < 2) return 0;
  const d = await decoder(s.source, s.format), times = d.tracks.selectedTrack!.repetitionCount;
  d.close();
  return times === Infinity ? 0 : times + 1;
}

/** An added picture as a frame: fitted inside the size of the image, with nothing around it. */
async function added(picture: Picture, w: number, h: number): Promise<ImageBitmap> {
  const own = await createImageBitmap(new ImageData(picture.data, picture.width, picture.height));
  if (picture.width === w && picture.height === h) return own;
  const c = new OffscreenCanvas(w, h), ctx = c.getContext('2d')!, k = Math.min(w / picture.width, h / picture.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(own, (w - picture.width * k) / 2, (h - picture.height * k) / 2, picture.width * k, picture.height * k);
  own.close();
  return c.transferToImageBitmap();
}

async function decodeFrames(s: Source, list: FrameRef[]): Promise<Still[]> {
  const needsFile = s.frames > 1 && list.some((f) => typeof f.at === 'number');
  const d = needsFile ? await decoder(s.source, s.format) : null, out: Still[] = [];
  try {
    for (const { at, delay } of list) {
      if (typeof at !== 'number') out.push({ bitmap: await added(at, s.w, s.h), delay: delay ?? 100 });
      else if (!d) out.push({ bitmap: await createImageBitmap(s.source), delay: delay ?? 100 });
      else {
        const { image } = await d.decode({ frameIndex: at });
        out.push({ bitmap: await createImageBitmap(image), delay: delay ?? delayOf(image) });
        image.close();
      }
    }
  } catch (e) {
    for (const f of out) f.bitmap.close();
    throw new Error('Not every frame of this animation can be read. The file may be damaged.', { cause: e });
  } finally { d?.close(); }
  return out;
}

/** The frames of an animation one at a time, as often as asked, so that a long one never sits in memory whole. */
export async function openFrames(s: Source) {
  const d = s.frames > 1 ? await decoder(s.source, s.format) : null, times = d?.tracks.selectedTrack!.repetitionCount ?? Infinity;
  return {
    loops: times === Infinity ? 0 : times + 1,
    async get({ at, delay }: FrameRef): Promise<Still> {
      if (typeof at !== 'number') return { bitmap: await added(at, s.w, s.h), delay: delay ?? 100 };
      if (!d) return { bitmap: await createImageBitmap(s.source), delay: delay ?? 100 };
      const { image } = await d.decode({ frameIndex: at });
      try { return { bitmap: await createImageBitmap(image), delay: delay ?? delayOf(image) }; } finally { image.close(); }
    },
    close() { d?.close(); },
  };
}

/** The frame these edits show: the file's number or the added picture behind it. */
export function shownFrame(s: Source, doc: Doc): FrameRef {
  const list = listOf(doc.animation.frames, s.frames);
  return list[Math.min(doc.animation.frame, list.length - 1)];
}

/** The picture being edited: the chosen frame, the upscaled part if given, or the whole image. */
export async function still(s: Source, doc: Doc, up: Upscaled | null = null): Promise<Still> {
  if (up) return { bitmap: await createImageBitmap(up.pixels), delay: 0, place: { x: up.rect.x, y: up.rect.y, scale: up.scale, w: s.w, h: s.h } };
  const ref = shownFrame(s, doc);
  return ref.at === 0 ? { bitmap: await createImageBitmap(s.source), delay: 0 } : { ...(await decodeFrames(s, [ref]))[0], delay: 0 };
}
/** The picture for a file, upscaled first when the edits ask for it. */
export const finished = async (s: Source, doc: Doc) => still(s, doc, await s.upscale?.(doc));

/** What goes into the output: every frame when the format keeps the animation, otherwise one. */
export async function stills(s: Source, to: Output, doc: Doc, only = false): Promise<Still[]> {
  const list = listOf(doc.animation.frames, s.frames);
  if (only || !keepsAnimation(to) || list.length < 2) return [await finished(s, doc)];
  if (s.w * s.h * list.length > 4e8) throw new Error(tooLong);
  const made = await decodeFrames(s, doc.animation.reverse ? list.toReversed() : list);
  return made.map((f) => ({ ...f, delay: Math.max(20, (f.delay * 100) / doc.animation.speed) }));
}
