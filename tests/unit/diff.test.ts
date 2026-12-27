import { describe, expect, it } from 'vitest';
import { compareTexts, wordDiff } from '../../src/lib/diff';

const show = (a: string, b: string, spaces = false) => compareTexts(a, b, { ignoreSpaces: spaces }).rows.map((r) => `${r.kind === 'same' ? ' ' : r.kind === 'out' ? '-' : '+'}${r.text}`);
describe('comparing texts', () => {
  it('marks lines that are only in one of them', () => {
    expect(show('a\nb\nc\nd\n', 'a\nc\nx\nd\n')).toEqual([' a', '-b', ' c', '+x', ' d']);
    expect(show('same\n', 'same\n')).toEqual([' same']);
    expect(show('', 'a')).toEqual(['+a']);
    expect(show('a', '')).toEqual(['-a']);
    expect(show('a  b ', 'a b', true)).toEqual([' a  b ']);
    expect(compareTexts('a\nb', 'a\nc\nd')).toMatchObject({ removed: 1, added: 2, blocks: [1] });
  });
  it('pairs changed lines and finds the changed words', () => {
    const { rows } = compareTexts('the quick fox', 'the slow fox');
    expect(rows.map((r) => r.other)).toEqual(['the slow fox', 'the quick fox']);
    expect(wordDiff('the quick fox', 'the slow fox')).toEqual([['the ', false], ['quick', true], [' fox', false]]);
    expect(wordDiff('abc def', 'ghi jkl')).toEqual([['abc def', false]]);
  });
  it('finds the fewest changes', () => {
    let seed = 1;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const longest = (a: string[], b: string[]) => {
      const row = new Array<number>(b.length + 1).fill(0);
      for (const x of a) { let corner = 0; b.forEach((y, j) => { const above = row[j + 1]; row[j + 1] = x === y ? corner + 1 : Math.max(above, row[j]); corner = above; }); }
      return row[b.length];
    };
    for (let round = 0; round < 300; round++) {
      const a = Array.from({ length: random(30) }, () => 'abcd'[random(4)]), b = Array.from({ length: random(30) }, () => 'abcd'[random(4)]);
      const { rows, removed } = compareTexts(a.join('\n'), b.join('\n'));
      expect(rows.filter((r) => r.kind !== 'in').map((r) => r.text)).toEqual(a.join('\n') ? a : []);
      expect(rows.filter((r) => r.kind !== 'out').map((r) => r.text)).toEqual(b.join('\n') ? b : []);
      expect(removed).toBe((a.join('\n') ? a.length : 0) - longest(a, b));
    }
  });
  it('stays quick with ten thousand lines', () => {
    const a = Array.from({ length: 10_000 }, (_, i) => `line ${i}`), b = a.map((l, i) => (i % 7 ? l : `changed ${i}`));
    const start = process.cpuUsage(); // not the clock, which also counts other programs
    expect(compareTexts(a.join('\n'), b.join('\n')).removed).toBe(1429);
    compareTexts(a.join('\n'), a.toReversed().join('\n'));
    compareTexts(a.join('\n'), a.map((l) => `${l}!`).join('\n'));
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(3000);
  });
});
