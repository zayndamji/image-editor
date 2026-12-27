import { describe, expect, it } from 'vitest';
import { formatJson, formatXml, guessKind, parseCsv, TextMistake, writeCsv } from '../../src/lib/formats';

const mistake = (run: () => unknown) => {
  try { run(); } catch (e) { const m = e as TextMistake; return [m.line, m.message]; }
  return null;
};

describe('JSON', () => {
  it('lays out and shrinks without changing any value', () => {
    const text = '{"big":12345678901234567890,"a":[1.50,{},[]],"s":"x \\" {,}"}';
    expect(formatJson(text, '  ')).toBe('{\n  "big": 12345678901234567890,\n  "a": [\n    1.50,\n    {},\n    []\n  ],\n  "s": "x \\" {,}"\n}');
    expect(formatJson(formatJson(text, '\t'), '')).toBe(text);
    expect(formatJson('[1]\n', '  ')).toBe('[\n  1\n]\n');
  });
  it('says the line of a mistake', () => {
    expect(mistake(() => formatJson('{\n  "a": 1,\n}', '  '))).toEqual([3, expect.stringContaining('comma')]);
    expect(mistake(() => formatJson('[1\n2]', '  '))).toEqual([2, expect.stringContaining('comma or ]')]);
    expect(mistake(() => formatJson('{a: 1}', '  '))).toEqual([1, expect.stringContaining('double quotes')]);
    expect(mistake(() => formatJson('["a\nb"]', '  '))).toEqual([1, expect.stringContaining('not finished')]);
    expect(mistake(() => formatJson('[1] x', '  '))).toEqual([1, expect.stringContaining('after the end')]);
    expect(mistake(() => formatJson('[', '  '))).toEqual([1, expect.stringContaining('ends too soon')]);
    expect(mistake(() => formatJson('', '  '))).not.toBeNull();
    expect(mistake(() => formatJson('['.repeat(50_000), ''))).not.toBeNull();
  });
});
describe('XML', () => {
  it('indents elements and leaves mixed text as it was', () => {
    expect(formatXml('<?xml version="1.0"?><a x="1"><b>hi <i>there</i></b><c/><!-- n --><d></d></a>', '  '))
      .toBe('<?xml version="1.0"?>\n<a x="1">\n  <b>hi <i>there</i></b>\n  <c/>\n  <!-- n -->\n  <d></d>\n</a>');
  });
  it('says the line of a mistake', () => {
    expect(mistake(() => formatXml('<a>\n<b>\n</a>', '  '))).toEqual([3, expect.stringContaining('</b>')]);
    expect(mistake(() => formatXml('<a>\n<b x=1/>\n</a>', '  '))).toEqual([2, expect.any(String)]);
    expect(mistake(() => formatXml('<a>\nfish & chips</a>', '  '))).toEqual([2, expect.stringContaining('&amp;')]);
    expect(mistake(() => formatXml('<a></a>\n<b/>', '  '))).toEqual([2, expect.stringContaining('one outer')]);
    expect(mistake(() => formatXml('<a x="1" x="2"/>', '  '))).toEqual([1, expect.stringContaining('twice')]);
    expect(mistake(() => formatXml('<a>\n', '  '))).toEqual([1, expect.stringContaining('never closed')]);
    expect(mistake(() => formatXml('plain', '  '))).not.toBeNull();
  });
});
describe('CSV', () => {
  it('reads quotes and finds the separator', () => {
    expect(parseCsv('a,b\n"x, y","say ""hi""\nthere"\n')).toMatchObject({ separator: ',', rows: [['a', 'b'], ['x, y', 'say "hi"\nthere']], lines: [1, 2], uneven: null });
    expect(parseCsv('a;b;c\n1,5;2;3').separator).toBe(';');
    expect(parseCsv('a\tb\n1\t2').separator).toBe('\t');
    expect(parseCsv('a|b\n1|').rows[1]).toEqual(['1', '']);
    expect(parseCsv('').rows).toEqual([]);
  });
  it('says where a row is wrong', () => {
    expect(parseCsv('a,b\n1,2,3\n4,5').uneven).toEqual({ line: 2, cells: 3, expected: 2 });
    expect(mistake(() => parseCsv('a,b\n1,"2'))).toEqual([2, expect.stringContaining('never closed')]);
    expect(mistake(() => parseCsv('a,b\n"1"x,2'))).toEqual([2, expect.stringContaining('quote')]);
  });
  it('writes rows back, quoting only when needed', () => {
    expect(writeCsv([['a;b', 'c'], ['"q"', ' d\n']], ';')).toBe('"a;b";c\n"""q""";" d\n"');
  });
  it('guesses the kind of text', () => {
    expect(guessKind('x.json', '')).toBe('json');
    expect(guessKind('x.txt', ' {"a":1}')).toBe('json');
    expect(guessKind('x.svg', '')).toBe('xml');
    expect(guessKind('x', '<a/>')).toBe('xml');
    expect(guessKind('x.tsv', '')).toBe('csv');
    expect(guessKind('x', 'a,b')).toBe('csv');
    expect(guessKind('x.txt', 'Hello, world.\nBye')).toBeNull();
    expect(guessKind('notes', '')).toBeNull();
  });
});
