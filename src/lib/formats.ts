/** Checking and laying out JSON, XML and CSV. Nothing here reads a value into a number, so no value changes. */
export type TextKind = 'json' | 'xml' | 'csv';

export class TextMistake extends Error {
  line: number;
  column: number;
  constructor(text: string, readonly at: number, message: string) {
    super(message);
    let line = 1, start = 0;
    for (let i = text.indexOf('\n'); i >= 0 && i < at; i = text.indexOf('\n', i + 1)) { line++; start = i + 1; }
    this.line = line;
    this.column = at - start + 1;
  }
}

/** What the name or the start of a text says it is, or nothing when neither does. */
export function guessKind(name: string, text: string): TextKind | null {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'json') return 'json';
  if (['xml', 'svg', 'html', 'xhtml', 'rss', 'plist', 'gpx'].includes(ext)) return 'xml';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  const first = text.trimStart()[0];
  return first === '{' || first === '[' ? 'json' : first === '<' ? 'xml' : looksSeparated(text) ? 'csv' : null;
}

/** Two or more cells on every line, none starting with a space as words after a comma do. */
function looksSeparated(text: string): boolean {
  try {
    // The last line of a long text may be cut off.
    const { rows } = parseCsv(text.length >= 1000 ? text.slice(0, text.lastIndexOf('\n') + 1) : text);
    return rows.length > 0 && rows[0].length > 1 && rows.every((r) => r.length === rows[0].length && !r.some((c) => c.startsWith(' ')));
  } catch { return false; }
}

const space = /[ \t\n\r]*/y;
// Written so that a long string is read straight through, without going back.
const string = /"[^"\\\u0000-\u001f]*(?:\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})[^"\\\u0000-\u001f]*)*"/y;
const scalar = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;

/** Lays out JSON with `indent` before each level, or on one line when `indent` is empty. Throws a TextMistake. */
export function formatJson(text: string, indent: string): string {
  const out: string[] = [], open: string[] = [];
  let at = 0, comma = false;
  const fail = (message: string): never => { throw new TextMistake(text, at, at >= text.length ? `The text ends too soon. ${message}` : message); };
  const skip = () => { space.lastIndex = at; space.exec(text); at = space.lastIndex; };
  const read = (pattern: RegExp) => { pattern.lastIndex = at; const m = pattern.exec(text); if (m) at = pattern.lastIndex; return m?.[0]; };
  const line = () => (indent ? `\n${indent.repeat(open.length)}` : '');
  const quoted = () => read(string) ?? fail('This text in quotes is not finished, or holds a line break or a backslash that means nothing.');
  const name = () => {
    skip();
    if (text[at] !== '"') fail(comma && text[at] === '}' ? 'There is a comma with nothing after it.' : 'A name in double quotes belongs here.');
    out.push(quoted());
    skip();
    if (text[at] !== ':') fail('A colon belongs here.');
    at++;
    out.push(indent ? ': ' : ':');
  };
  for (;;) {
    skip();
    const c = text[at];
    if (c === '{' || c === '[') {
      if (open.length >= 1000) fail('This is nested too deeply to lay out.');
      at++;
      skip();
      const close = c === '{' ? '}' : ']';
      if (text[at] === close) { at++; out.push(c + close); } else {
        open.push(close);
        comma = false;
        out.push(c + line());
        if (c === '{') name();
        continue;
      }
    } else if (c === '"') out.push(quoted());
    else out.push(read(scalar) ?? fail(comma && c === ']' ? 'There is a comma with nothing after it.' : 'A value belongs here, such as text in double quotes or a number.'));
    // A value has ended: close what it ends, then either go on after a comma or finish.
    for (;;) {
      skip();
      const close = open.at(-1);
      if (!close) {
        if (at < text.length) fail('There is more text after the end of the JSON.');
        return out.join('') + (text.endsWith('\n') ? '\n' : '');
      }
      if (text[at] === close) { at++; open.pop(); out.push(line() + close); continue; }
      if (text[at] !== ',') fail(`A comma or ${close} belongs here.`);
      at++;
      comma = true;
      out.push(`,${line()}`);
      if (close === '}') name();
      break;
    }
  }
}

const xmlName = '[\\p{L}_:][\\p{L}\\p{N}\\p{M}._:-]*';
const parts = {
  comment: /<!--[\s\S]*?-->/y, data: /<!\[CDATA\[[\s\S]*?\]\]>/y, instruction: /<\?[\s\S]*?\?>/y, doctype: /<!DOCTYPE[^[>]*(?:\[[^\]]*\])?\s*>/iy,
  close: new RegExp(`</(${xmlName})\\s*>`, 'uy'), open: new RegExp(`<(${xmlName})`, 'uy'), attribute: new RegExp(`\\s+(${xmlName})\\s*=\\s*("[^<"]*"|'[^<']*')`, 'uy'),
  end: /\s*(\/?)>/y, text: /[^<]+/y,
};
interface Piece { from: number; to: number; kind: 'open' | 'close' | 'empty' | 'text' | 'data' | 'other'; name: string; verbatim?: boolean; pair?: number }

/** Splits XML into its pieces, checking that it is well formed. */
function readXml(text: string): Piece[] {
  const pieces: Piece[] = [], open: number[] = [];
  let at = 0, roots = 0;
  const fail = (message: string, where = at): never => { throw new TextMistake(text, where, message); };
  const read = (pattern: RegExp) => { pattern.lastIndex = at; const m = pattern.exec(text); if (m) at = pattern.lastIndex; return m; };
  const ampersands = (part: string, from: number) => {
    const bad = /&(?!(?:#\d+|#x[0-9a-fA-F]+|[\p{L}_:][\p{L}\p{N}._:-]*);)/u.exec(part);
    if (bad) fail('A lone & has to be written as &amp;.', from + bad.index);
  };
  const root = (from: number) => { if (!open.length && roots++) fail('There can only be one outer element.', from); };
  while (at < text.length) {
    const from = at, add = (kind: Piece['kind'], name = '') => pieces.push({ from, to: at, kind, name }) - 1;
    if (read(parts.comment) || read(parts.instruction) || read(parts.doctype)) add('other');
    else if (read(parts.data)) { if (!open.length) fail('A CDATA part has to be inside an element.', from); add('data'); }
    else if (text.startsWith('<!', at)) fail('This <! part is not finished.');
    else if (text.startsWith('</', at)) {
      const m = read(parts.close), last = open.pop();
      if (!m) fail('This closing tag is not finished.');
      if (last === undefined) fail(`</${m![1]}> closes nothing.`, from);
      if (pieces[last!].name !== m![1]) fail(`</${pieces[last!].name}> belongs here, not </${m![1]}>.`, from);
      pieces[last!].pair = add('close', m![1]);
    } else if (text[at] === '<') {
      const m = read(parts.open);
      if (!m) fail('A < in text has to be written as &lt;.');
      const names = new Set<string>();
      for (let a = read(parts.attribute); a; a = read(parts.attribute)) {
        if (names.has(a[1])) fail(`The attribute ${a[1]} is there twice.`, a.index);
        names.add(a[1]);
        ampersands(a[2], at - a[2].length);
      }
      const end = read(parts.end) ?? fail(`The tag <${m![1]}> is not finished. Each attribute needs a value in quotes.`);
      root(from);
      if (end[1]) add('empty', m![1]); else open.push(add('open', m![1]));
    } else {
      const m = read(parts.text)![0];
      ampersands(m, from);
      if (m.trim() && !open.length) fail('There is text outside the outer element.', from + m.search(/\S/));
      add('text');
    }
  }
  if (open.length) { const p = pieces[open.at(-1)!]; fail(`<${p.name}> is never closed.`, p.from); }
  if (!roots) fail('There is no element here.', 0);
  return pieces;
}

/** Puts each element on its own line. An element that holds text of its own is left exactly as written. */
export function formatXml(text: string, indent: string): string {
  const pieces = readXml(text), out: string[] = [];
  let depth = 0;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.kind === 'text' && !text.slice(p.from, p.to).trim()) continue;
    if (p.kind === 'close') depth--;
    let to = p.to;
    if (p.kind === 'open') {
      let words = false, elements = false;
      for (let j = i + 1; j < p.pair!; j++) {
        const child = pieces[j];
        if (child.kind === 'data' || (child.kind === 'text' && text.slice(child.from, child.to).trim())) words = true;
        else if (child.kind !== 'text') elements = true;
        if (child.kind === 'open') j = child.pair!;
      }
      if (words || !elements || /\sxml:space\s*=\s*["']preserve/.test(text.slice(p.from, p.to))) { to = pieces[p.pair!].to; i = p.pair!; } else depth++;
    }
    const level = p.kind === 'open' && to === p.to ? depth - 1 : depth;
    out.push(indent.repeat(Math.min(level, 100)) + text.slice(p.from, to).trim());
  }
  return out.join('\n') + (text.endsWith('\n') ? '\n' : '');
}

export const separators = { ',': 'Comma', ';': 'Semicolon', '\t': 'Tab', '|': 'Bar |' };
export type Separator = keyof typeof separators;
export interface Csv {
  separator: Separator;
  rows: string[][];
  /** The line each row starts on. */
  lines: number[];
  columns: number;
  /** The first row with another number of cells than the first one. */
  uneven: { line: number; cells: number; expected: number } | null;
}

function readCsv(text: string, separator: Separator, most = Infinity) {
  const rows: string[][] = [], lines: number[] = [], plain = separator === '\t' ? /[^\t\n]*/y : separator === '|' ? /[^|\n]*/y : separator === ';' ? /[^;\n]*/y : /[^,\n]*/y;
  let at = 0, line = 1, row: string[] = [], starts = 1;
  while (at < text.length && rows.length < most) {
    let cell: string;
    if (text[at] === '"') {
      const from = at;
      let end = at + 1;
      for (;;) {
        end = text.indexOf('"', end);
        if (end < 0) throw new TextMistake(text, from, 'A quoted cell that starts here is never closed.');
        if (text[end + 1] !== '"') break;
        end += 2;
      }
      cell = text.slice(at + 1, end).replaceAll('""', '"');
      for (let i = cell.indexOf('\n'); i >= 0; i = cell.indexOf('\n', i + 1)) line++;
      at = end + 1;
      if (at < text.length && text[at] !== separator && text[at] !== '\n') throw new TextMistake(text, at, 'After a closing quote comes the separator or a new line. A quote inside a cell is written twice.');
    } else {
      plain.lastIndex = at;
      cell = plain.exec(text)![0];
      at = plain.lastIndex;
    }
    row.push(cell);
    if (text[at] === separator) { at++; if (at === text.length) row.push(''); else continue; }
    else if (text[at] === '\n') { at++; line++; }
    rows.push(row);
    lines.push(starts);
    starts = line;
    row = [];
  }
  return { rows, lines };
}

/** The separator that splits the first rows most evenly. */
function findSeparator(text: string): Separator {
  let best: Separator = ',', top = 0;
  for (const separator of Object.keys(separators) as Separator[]) {
    try {
      const { rows } = readCsv(text.slice(0, 20_000), separator, 20), columns = rows[0]?.length ?? 0;
      const score = columns > 1 ? rows.filter((r) => r.length === columns).length * 1000 + columns : 0;
      if (score > top) { top = score; best = separator; }
    } catch { /* A quote cut off or out of place means this is not the separator. */ }
  }
  return best;
}

export function parseCsv(text: string, separator = findSeparator(text)): Csv {
  const { rows, lines } = readCsv(text, separator), expected = rows[0]?.length ?? 0;
  let columns = 0, uneven: Csv['uneven'] = null;
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].length;
    if (cells > columns) columns = cells;
    if (!uneven && cells !== expected) uneven = { line: lines[i], cells, expected };
  }
  return { separator, rows, lines, columns, uneven };
}

export const writeCsv = (rows: string[][], separator: Separator) =>
  rows.map((row) => row.map((cell) => (cell.includes(separator) || /^[\s"]|\s$|[\n"]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(separator)).join('\n');
