// The timing and placing of a slideshow. No browser needed.

export interface SlideOptions {
  /** Seconds each picture is seen, with its fades. */
  seconds: number;
  /** Seconds in which one picture turns into the next. */
  fade: number;
  turn: 'cross' | 'black' | 'none';
  /** Moves slowly into each picture. */
  zoom: boolean;
  w: number; h: number;
  /** What shows where a picture doesn't fill the frame. `fill` cuts its edges off instead. */
  back: 'black' | 'white' | 'blur' | 'fill';
}
/** A picture that shows at some moment: which one, how strongly from 0 to 1, and how far through its own time it is. */
export interface Shown { index: number; alpha: number; share: number }

const fadeOf = (o: SlideOptions) => (o.turn === 'none' ? 0 : Math.min(o.fade, o.seconds / 2));
export const slideshowSeconds = (count: number, o: SlideOptions) => count * o.seconds - (o.turn === 'cross' ? (count - 1) * fadeOf(o) : 0);

/** What to draw at a moment, from the bottom up. Black shows through whatever isn't solid. */
export function slidesAt(count: number, o: SlideOptions, time: number): Shown[] {
  const fade = fadeOf(o), step = o.seconds - (o.turn === 'cross' ? fade : 0), index = Math.min(count - 1, Math.max(0, Math.floor(time / step + 1e-9))), into = time - index * step;
  const share = (at: number) => Math.min(1, Math.max(0, at / o.seconds));
  if (o.turn === 'black') {
    const half = fade / 2, light = Math.min(index ? into / Math.max(half, 1e-6) : 1, index < count - 1 ? (o.seconds - into) / Math.max(half, 1e-6) : 1);
    return [{ index, alpha: fade ? Math.min(1, Math.max(0, light)) : 1, share: share(into) }];
  }
  if (o.turn === 'cross' && index && into < fade) return [{ index: index - 1, alpha: 1, share: share(step + into) }, { index, alpha: into / fade, share: share(into) }];
  return [{ index, alpha: 1, share: share(into) }];
}

/** Where a picture goes in the frame, as large as fits, or covering it. `share` moves it from its size to 8% larger. */
export function slidePlace(p: { w: number; h: number }, o: SlideOptions, share: number) {
  const k = (o.back === 'fill' ? Math.max(o.w / p.w, o.h / p.h) : Math.min(o.w / p.w, o.h / p.h)) * (o.zoom ? 1 + 0.08 * share : 1), w = p.w * k, h = p.h * k;
  return { x: (o.w - w) / 2, y: (o.h - h) / 2, w, h };
}
