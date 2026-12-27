import { describe, expect, it } from 'vitest';
import { slidePlace, slidesAt, slideshowSeconds, type SlideOptions } from '../../src/lib/slides';

const o: SlideOptions = { seconds: 4, fade: 1, turn: 'cross', zoom: false, w: 1920, h: 1080, back: 'black' };
describe('a slideshow', () => {
  it('knows its length', () => {
    expect(slideshowSeconds(3, o)).toBe(10);
    expect(slideshowSeconds(3, { ...o, turn: 'black' })).toBe(12);
    expect(slideshowSeconds(3, { ...o, fade: 9 })).toBe(8); // a fade is at most half of the time
  });
  it('blends each picture into the next', () => {
    expect(slidesAt(3, o, 0.2)).toEqual([{ index: 0, alpha: 1, share: 0.05 }]);
    expect(slidesAt(3, o, 3.5).map((s) => [s.index, s.alpha])).toEqual([[0, 1], [1, 0.5]]);
    expect(slidesAt(3, o, 4.5).map((s) => s.index)).toEqual([1]);
    expect(slidesAt(3, o, 9.99).map((s) => s.index)).toEqual([2]);
    expect(slidesAt(1, o, 0)).toHaveLength(1);
  });
  it('goes through black, but not at the very start or end', () => {
    const b = { ...o, turn: 'black' as const };
    expect([0, 3.75, 4, 4.25, 11.9].map((t) => slidesAt(3, b, t)[0].alpha)).toEqual([1, 0.5, 0, 0.5, 1]);
  });
  it('places a picture inside the frame, or over all of it', () => {
    expect(slidePlace({ w: 1000, h: 2000 }, o, 0)).toEqual({ x: 690, y: 0, w: 540, h: 1080 });
    expect(slidePlace({ w: 1000, h: 2000 }, { ...o, back: 'fill' }, 0)).toEqual({ x: 0, y: -1380, w: 1920, h: 3840 });
    expect(slidePlace({ w: 1920, h: 1080 }, { ...o, zoom: true }, 1).w).toBeCloseTo(1920 * 1.08);
  });
});
