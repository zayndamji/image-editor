import { describe, expect, it } from 'vitest';
import { patternProblem, runPattern } from '../../src/lib/pattern';

const o = { matchCase: false, words: false };
describe('find with patterns', () => {
  it('finds matches, line by line for ^ and $', () => {
    expect(runPattern({ kind: 'find', text: 'ab1\nab22', query: '\\d+$', to: '', ...o })).toEqual({ found: [[2, 3], [6, 8]] });
    expect(runPattern({ kind: 'find', text: 'Cat cat concat', query: 'c.t', to: '', matchCase: false, words: true })).toEqual({ found: [[0, 3], [4, 7]] });
  });
  it('replaces every match, with groups and line breaks', () => {
    expect(runPattern({ kind: 'all', text: 'a=1, b=2', query: '(\\w)=(\\d)', to: '$2=$1\\n', ...o })).toEqual({ text: '1=a\n, 2=b\n', count: 2 });
  });
  it('replaces only the match at one place', () => {
    expect(runPattern({ kind: 'one', text: 'x1 x2 x3', query: 'x(\\d)', to: 'item $1', at: 3, ...o })).toEqual({ text: 'x1 item 2 x3', end: 9 });
  });
  it('says what is wrong with an unfinished pattern', () => {
    expect(patternProblem('(a', o)).toMatch(/isn’t complete/);
    expect(patternProblem('(a)', o)).toBe('');
    expect(patternProblem('', o)).toBe('');
  });
});
