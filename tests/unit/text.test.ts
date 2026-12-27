import { describe, expect, it } from 'vitest';
import { addAffixes, changeCase, changeLines, countText, decodeText, encodeText, findAll, isText, joinLines, lineRange, numberLines, removeAccents, replaceAll } from '../../src/lib/text';

const bytes = (...b: number[]) => new Uint8Array(b), utf8 = (s: string) => new TextEncoder().encode(s);

describe('text files', () => {
  it('tells text from other files', () => {
    expect(isText(utf8('hello\n\tworld'))).toBe(true);
    expect(isText(utf8('ééé').subarray(0, 5))).toBe(true); // cut in the middle of a letter
    expect(isText(bytes())).toBe(true);
    expect(isText(bytes(0x68, 0, 1, 2))).toBe(false);
    expect(isText(utf8('%PDF-1.7\nstream'))).toBe(false);
    expect(isText(bytes(0xff, 0xfe, 0x68, 0))).toBe(true);
  });
  it('reads common encodings and keeps the kind of line ending', () => {
    expect(decodeText(utf8('a\r\nb\r\n'))).toEqual({ text: 'a\nb\n', eol: '\r\n' });
    expect(decodeText(utf8('\ufeffhé'))).toEqual({ text: 'hé', eol: '\n' });
    expect(decodeText(bytes(0xff, 0xfe, 0x68, 0, 0x69, 0))!.text).toBe('hi');
    expect(decodeText(bytes(0x63, 0x61, 0x66, 0xe9))!.text).toBe('café');
    expect(decodeText(bytes(0x68, 0, 0x69))).toBeNull();
    expect(new TextDecoder().decode(encodeText('a\nb', '\r\n'))).toBe('a\r\nb');
  });
});
describe('text edits', () => {
  it('finds and replaces plain text, not patterns', () => {
    expect(findAll('Cat cat concat', 'cat', { matchCase: false, words: false })).toEqual([[0, 3], [4, 7], [11, 14]]);
    expect(findAll('Cat cat concat', 'cat', { matchCase: true, words: true })).toEqual([[4, 7]]);
    expect(findAll('a.b axb', 'a.b', { matchCase: false, words: false })).toHaveLength(1);
    expect(findAll('abc', '', { matchCase: false, words: false })).toEqual([]);
    expect(findAll('été étés', 'été', { matchCase: false, words: true })).toEqual([[0, 3]]);
    expect(replaceAll('1 and 1', '1', '$&!', { matchCase: false, words: false })).toBe('$&! and $&!');
  });
  it('changes case', () => {
    expect(changeCase('hello THERE', 'upper')).toBe('HELLO THERE');
    expect(changeCase("it's a NEW day", 'title')).toBe("It's A New Day");
    expect(changeCase('HELLO THERE. how ARE you?\nfine', 'sentence')).toBe('Hello there. How are you?\nFine');
  });
  it('works on lines and keeps the last line break', () => {
    expect(changeLines('b\na10\na2\n', 'sort')).toBe('a2\na10\nb\n');
    expect(changeLines('a\nb\nc', 'reverse')).toBe('c\nb\na');
    expect(changeLines('a\nb\na\n', 'unique')).toBe('a\nb\n');
    expect(changeLines('a\n\n  \nb', 'empty')).toBe('a\nb');
    expect(changeLines('  a  \n\tb', 'trim')).toBe('a\nb');
    expect(changeLines('', 'sort')).toBe('');
  });
  it('widens a selection to whole lines', () => {
    expect(lineRange('one\ntwo\nthree', 5, 9)).toEqual([4, 13]);
    expect(lineRange('\none', 0, 2)).toEqual([0, 4]);
    expect(lineRange('one\ntwo\nthree', 0, 4)).toEqual([0, 3]); // the line after the break isn't selected
  });
  it('counts', () => {
    expect(countText('Hi there 👋🏽\n\nbye')).toMatchObject({ words: 3, characters: 15, lines: 3, paragraphs: 2 });
    expect(countText('')).toMatchObject({ words: 0, characters: 0, lines: 0, paragraphs: 0 });
  });
});
describe('more cleanup', () => {
  it('numbers lines and keeps the last line break', () => {
    expect(numberLines('a\n\nb\n')).toBe('1. a\n2. \n3. b\n');
    expect(numberLines('')).toBe('');
  });
  it('joins lines', () => {
    expect(joinLines('a\nb\nc\n', ', ')).toBe('a, b, c\n');
    expect(joinLines('a\nb', '')).toBe('ab');
  });
  it('adds text before and after each line', () => {
    expect(addAffixes('a\nb\n', '- ', ';')).toBe('- a;\n- b;\n');
    expect(addAffixes('a', '$&', '')).toBe('$&a');
  });
  it('removes accents but leaves other writing alone', () => {
    expect(removeAccents('Crème Brûlée, São Łódź, Ørsted')).toBe('Creme Brulee, Sao Lodz, Orsted');
    expect(removeAccents('e\u0301')).toBe('e');
    expect(removeAccents('ばか й हिन्दी 한글')).toBe('ばか й हिन्दी 한글');
  });
});
