export type Eol = '\n' | '\r\n';
export interface FindOptions { matchCase: boolean; words: boolean }
export type CaseChange = 'upper' | 'lower' | 'title' | 'sentence';
export type LineChange = 'sort' | 'sortDown' | 'reverse' | 'unique' | 'empty' | 'trim';

const wide = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null);
/** Text has no control characters except tabs, line breaks and the like. */
const plain = (b: Uint8Array) => b.every((v) => v > 31 || (v > 7 && v < 14) || v === 27);

/** Whether a file is text, judged by its first bytes. */
export const isText = (head: Uint8Array) => !!wide(head) || (plain(head) && String.fromCharCode(...head.subarray(0, 5)) !== '%PDF-');

/** Reads UTF-8, UTF-16 or old Windows text. Line breaks become \n, and `eol` says what they were. */
export function decodeText(b: Uint8Array): { text: string; eol: Eol } | null {
  const name = wide(b);
  if (!name && !plain(b)) return null;
  let raw: string;
  try { raw = new TextDecoder(name ?? 'utf-8', { fatal: true }).decode(b); } catch { raw = new TextDecoder('windows-1252').decode(b); }
  return { text: raw.replace(/\r\n?/g, '\n'), eol: raw.includes('\r\n') ? '\r\n' : '\n' };
}
export const encodeText = (text: string, eol: Eol) => new TextEncoder().encode(eol === '\n' ? text : text.replaceAll('\n', eol));

function finder(query: string, o: FindOptions) {
  const exact = query.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&'), letter = '[\\p{L}\\p{N}_]';
  return new RegExp(o.words ? `(?<!${letter})${exact}(?!${letter})` : exact, o.matchCase ? 'gu' : 'giu');
}
/** Where the words are, as start and end positions. */
export const findAll = (text: string, query: string, o: FindOptions): [number, number][] =>
  query ? Array.from(text.matchAll(finder(query, o)), (m) => [m.index, m.index + m[0].length]) : [];
export const replaceAll = (text: string, query: string, to: string, o: FindOptions) => (query ? text.replace(finder(query, o), () => to) : text);

export function changeCase(text: string, to: CaseChange): string {
  if (to === 'upper') return text.toLocaleUpperCase();
  const low = text.toLocaleLowerCase();
  if (to === 'lower') return low;
  return to === 'title' ? low.replace(/(?<![\p{L}\p{N}'’])\p{L}/gu, (c) => c.toLocaleUpperCase())
    : low.replace(/(^|[.!?]\s+|\n\s*)(\p{L})/gu, (_, start: string, c: string) => start + c.toLocaleUpperCase());
}

const order = new Intl.Collator(undefined, { numeric: true });
export function changeLines(text: string, to: LineChange): string {
  const end = text.endsWith('\n') ? '\n' : '', lines = (end ? text.slice(0, -1) : text).split('\n');
  const next = to === 'sort' ? lines.toSorted(order.compare) : to === 'sortDown' ? lines.toSorted((a, b) => order.compare(b, a)) : to === 'reverse' ? lines.toReversed()
    : to === 'unique' ? [...new Set(lines)] : to === 'empty' ? lines.filter((l) => l.trim()) : lines.map((l) => l.trim());
  return next.join('\n') + end;
}
/** Runs on the lines, keeping the line break at the very end as it was. */
function onLines(text: string, run: (lines: string[]) => string[], between = '\n'): string {
  if (!text) return text;
  const end = text.endsWith('\n') ? '\n' : '';
  return run((end ? text.slice(0, -1) : text).split('\n')).join(between) + end;
}
export const numberLines = (text: string) => onLines(text, (l) => l.map((line, i) => `${i + 1}. ${line}`));
export const joinLines = (text: string, between: string) => onLines(text, (l) => l, between);
export const addAffixes = (text: string, before: string, after: string) => onLines(text, (l) => l.map((line) => before + line + after));

const stroked: Record<string, string> = { ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ħ: 'h', Ħ: 'H' };
/** Takes accents off Latin and Greek letters. Marks in other writing systems are part of the letter, so they stay. */
export const removeAccents = (text: string) =>
  text.normalize('NFD').replace(/([\p{Script=Latin}\p{Script=Greek}])[\u0300-\u036f]+/gu, '$1').replace(/[øØłŁđĐħĦ]/g, (c) => stroked[c]).normalize('NFC');

/** The whole lines a selection touches, without the last line break. */
export function lineRange(text: string, from: number, to: number): [number, number] {
  if (to > from && text[to - 1] === '\n') to--;
  const end = text.indexOf('\n', to);
  return [from ? text.lastIndexOf('\n', from - 1) + 1 : 0, end < 0 ? text.length : end];
}

/** Where line `n` starts and ends, counting from 1. Past either end means the first or last line. */
export function lineAt(text: string, n: number): [number, number] {
  let from = 0;
  for (let i = 1; i < n; i++) {
    const next = text.indexOf('\n', from);
    if (next < 0) break;
    from = next + 1;
  }
  const end = text.indexOf('\n', from);
  return [from, end < 0 ? text.length : end];
}

export const countWords = (text: string) => { let n = 0; for (const m of text.matchAll(/\S+/g)) if (/[\p{L}\p{N}]/u.test(m[0])) n++; return n; };
export function countText(text: string) {
  // Counts what a person sees as one character, which is slow, so very long texts count each code point.
  const parts = text.length < 200_000 ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text) : text;
  let characters = 0, spaces = 0;
  for (const p of parts) { characters++; if (/^\s/.test(typeof p === 'string' ? p : p.segment)) spaces++; }
  return {
    words: countWords(text), characters, withoutSpaces: characters - spaces, lines: text ? text.split('\n').length : 0,
    paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim()).length,
  };
}
