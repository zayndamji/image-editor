// Edits set before any file is open, moved onto the file that is opened next.
import { defaultDoc, type Doc } from './doc';
import { fitRatio, orientedSize } from './geometry';

interface Size { w: number; h: number }

/**
 * Only what makes sense on a picture nobody has seen yet. Places drawn or brushed on the stand-in would land
 * anywhere, so they stay behind. A crop keeps its shape and takes as much of the picture as fits.
 */
export function carry(plan: Doc, from: Size, to: Size): Doc {
  const { resize, upscale, adjust, curves, effects, transparency, recolor, frame, smear, denoise, distort, text, stamps, meta, music, steady, shape, clip } = plan;
  const { crop } = shape, before = orientedSize(from.w, from.h, shape.turns), full = orientedSize(to.w, to.h, shape.turns);
  const cropped = crop && (crop.w !== before.w || crop.h !== before.h);
  return {
    ...defaultDoc, resize, upscale, adjust, curves, effects, transparency, recolor, frame, smear, denoise, distort, text, stamps, meta, music, steady,
    shape: { ...shape, crop: cropped ? fitRatio(crop.w / crop.h, full.w, full.h, shape.angle) : null },
    clip: { ...defaultDoc.clip, mute: clip.mute, volume: clip.volume, speed: clip.speed, direction: clip.direction, times: clip.times, fadeIn: clip.fadeIn, fadeOut: clip.fadeOut },
  };
}
