import { describe, expect, it } from 'vitest';
import type { Mark } from '../../src/lib/doc';
import type { Matrix } from '../../src/lib/geometry';
import { markPath, moveMark, setCorner } from '../../src/lib/marks';

const same: Matrix = [1, 0, 0, 1, 0, 0], mark = (kind: Mark['kind'], points: [number, number][], more: Partial<Mark> = {}): Mark => ({ id: 1, kind, points, color: '#ff0000', size: 1, fill: false, ...more });
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('marks', () => {
  it('scale their thickness with the picture, not with its stretch direction', () => {
    expect(markPath(mark('line', [[0, 0], [100, 0]]), same, 400, 200).width).toBe(2);
    expect(markPath(mark('line', [[0, 0], [100, 0]]), [2, 0, 0, 2, 0, 0], 400, 200).width).toBe(4);
    expect(markPath(mark('line', [[0, 0], [100, 0]]), [0, 1, -1, 0, 0, 0], 400, 200).width).toBeCloseTo(2);
  });
  it('end an arrow exactly at its tip, with the line hidden under the head', () => {
    const { line, solid } = markPath(mark('arrow', [[0, 50], [200, 50]]), same, 400, 200), head = numbers(solid);
    expect(head.slice(0, 2)).toEqual([200, 50]);
    expect(Math.max(...head.filter((_, i) => i % 2 === 0))).toBe(200);
    expect(numbers(line)[2]).toBeLessThan(200);
    expect(numbers(line)[2]).toBeGreaterThan(Math.min(...head.filter((_, i) => i % 2 === 0)));
  });
  it('keep a short arrow from being all head', () => {
    expect(Math.min(...numbers(markPath(mark('arrow', [[0, 0], [6, 0]], { size: 5 }), same, 400, 200).solid).filter((_, i) => i % 2 === 0))).toBeGreaterThan(0);
  });
  it('draw a dot for a single tap, and boxes from any corner', () => {
    expect(markPath(mark('pen', [[5, 5]]), same, 100, 100).line).toMatch(/^M5 5L/);
    expect(numbers(markPath(mark('box', [[30, 40], [10, 20]]), same, 100, 100).line).sort((a, b) => a - b)).toEqual([10, 10, 20, 20, 30, 30, 40, 40]);
    const filled = markPath(mark('oval', [[0, 0], [10, 10]], { fill: true }), same, 100, 100);
    expect([filled.line, filled.solid.length > 0]).toEqual(['', true]);
  });
  it('move and change shape', () => {
    expect(moveMark(mark('line', [[0, 0], [10, 10]]), 5, -5).points).toEqual([[5, -5], [15, 5]]);
    expect(setCorner(mark('arrow', [[0, 0], [10, 10]]), 1, 20, 30).points).toEqual([[0, 0], [20, 30]]);
  });
});
