import { describe, expect, it } from 'vitest';
import { outputTime, placeAt, playlist, resultSeconds, shade } from '../../src/lib/playlist';
import { noClip } from '../../src/lib/video';

const plain = (from: number, to: number) => ({ start: from, end: to, backwards: false, hold: null });
describe('the order a video is played in', () => {
  it('is one step for a plain video, and one for each kept part', () => {
    expect(playlist(noClip, 10)).toEqual([plain(0, 10)]);
    const parts = [{ from: 0, to: 4, keep: true }, { from: 4, to: 6, keep: false }, { from: 6, to: 10, keep: true }];
    expect(playlist({ ...noClip, parts }, 10)).toEqual([plain(0, 4), plain(6, 10)]);
  });
  it('turns around, there and back, and again', () => {
    const parts = [{ from: 0, to: 4, keep: true }, { from: 4, to: 6, keep: false }, { from: 6, to: 10, keep: true }], back = (a: number, b: number) => ({ ...plain(a, b), backwards: true });
    expect(playlist({ ...noClip, parts, direction: 'backwards' }, 10)).toEqual([back(6, 10), back(0, 4)]);
    expect(playlist({ ...noClip, direction: 'both' }, 10)).toEqual([plain(0, 10), back(0, 10)]);
    expect(playlist({ ...noClip, times: 3 }, 10)).toHaveLength(3);
    expect(resultSeconds({ ...noClip, times: 3, speed: 200 }, 10)).toBe(15);
  });
  it('stands still where asked, for as long as asked at any speed', () => {
    const clip = { ...noClip, speed: 200, holds: [{ at: 4, seconds: 2 }] };
    expect(playlist(clip, 10)).toEqual([plain(0, 4), { start: 4, end: 4, backwards: false, hold: 2 }, plain(4, 10)]);
    expect(resultSeconds(clip, 10)).toBe(7);
    expect(playlist({ ...clip, end: 3 }, 10)).toEqual([plain(0, 3)]); // it was cut off
    expect(playlist({ ...clip, holds: [{ at: 0, seconds: 1 }] }, 10)[0].hold).toBe(1);
  });
  it('finds the moment of the original for a moment of the result, and the other way round', () => {
    const clip = { ...noClip, direction: 'both' as const, holds: [{ at: 4, seconds: 2 }] }, steps = playlist(clip, 10);
    expect(placeAt(steps, 100, 3)).toEqual({ step: 0, time: 3 });
    expect(placeAt(steps, 100, 5)).toEqual({ step: 1, time: 4 });
    expect(placeAt(steps, 100, 7)).toEqual({ step: 2, time: 5 });
    expect(placeAt(steps, 100, 13).time).toBe(9);
    expect(placeAt(steps, 100, 99).time).toBe(0);
    expect(outputTime(clip, 10, 5)).toBe(7);
    const parts = [{ from: 0, to: 4, keep: true }, { from: 4, to: 6, keep: false }, { from: 6, to: 10, keep: true }];
    expect([3, 5, 7].map((t) => outputTime({ ...noClip, parts }, 10, t))).toEqual([3, 4, 5]);
    expect(outputTime({ ...noClip, parts, speed: 200 }, 10, 7)).toBe(2.5);
  });
  it('gets darker towards the ends when it fades', () => {
    const clip = { ...noClip, fadeIn: 1, fadeOut: 2 };
    expect([0, 0.5, 1, 7, 9, 10].map((t) => shade(clip, t, 10))).toEqual([1, 0.5, 0, 0, 0.5, 1]);
  });
});
