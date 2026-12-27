import { describe, expect, it } from 'vitest';
import { equalParts, joinPart, keptParts, keptSeconds, moveSplit, outputTime, setKept, splitAt } from '../../src/lib/parts';
import { noClip } from '../../src/lib/video';

const three = setKept(splitAt(splitAt([], 10, 4), 10, 6), 1, false); // 0 to 4, not 4 to 6, 6 to 10

describe('parts of a video', () => {
  it('splits at a time, but never into tiny parts', () => {
    expect(splitAt([], 10, 4)).toEqual([{ from: 0, to: 4, keep: true }, { from: 4, to: 10, keep: true }]);
    expect(splitAt([], 10, 0.02)).toEqual([]);
    expect(splitAt(three, 10, 4.01)).toEqual(three);
    expect(splitAt(three, 10, 5)[2]).toEqual({ from: 5, to: 6, keep: false }); // both halves stay as they were
  });
  it('keeps what is left, inside the trim, as few runs as possible', () => {
    expect(keptParts(noClip, 10)).toEqual([{ start: 0, end: 10 }]);
    expect(keptParts({ ...noClip, parts: splitAt([], 10, 4) }, 10)).toEqual([{ start: 0, end: 10 }]);
    expect(keptParts({ ...noClip, parts: three }, 10)).toEqual([{ start: 0, end: 4 }, { start: 6, end: 10 }]);
    expect(keptParts({ ...noClip, parts: three, start: 1, end: 5 }, 10)).toEqual([{ start: 1, end: 4 }]);
    expect(keptParts({ ...noClip, parts: splitAt([], 10, 4) }, 10, true)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 10 }]);
    expect(keptSeconds({ ...noClip, parts: three, speed: 200 }, 10)).toBe(4);
  });
  it('never keeps nothing', () => {
    expect(setKept(setKept(three, 0, false), 2, false)[2].keep).toBe(true);
    expect(keptParts({ ...noClip, parts: three, start: 4.5, end: 5.5 }, 10)).toEqual([{ start: 4.5, end: 5.5 }]); // a trim inside a removed part wins
  });
  it('moves a split between its neighbours, and takes one away', () => {
    expect(moveSplit(three, 1, 5)[1]).toEqual({ from: 5, to: 6, keep: false });
    expect(moveSplit(three, 1, 9)[1].from).toBeCloseTo(5.9);
    expect(joinPart(three, 1)).toEqual([{ from: 0, to: 6, keep: true }, { from: 6, to: 10, keep: true }]);
    expect(joinPart(splitAt([], 10, 4), 1)).toEqual([]);
  });
  it('says where a moment ends up in the result', () => {
    const clip = { ...noClip, parts: three };
    expect(outputTime(clip, 10, 3)).toBe(3);
    expect(outputTime(clip, 10, 5)).toBe(4);
    expect(outputTime(clip, 10, 7)).toBe(5);
    expect(outputTime({ ...clip, speed: 200 }, 10, 7)).toBe(2.5);
  });
  it('makes equal parts', () => expect(equalParts(9, 3).map((p) => p.to)).toEqual([3, 6, 9]));
});
