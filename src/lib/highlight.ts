/** Syntax colors for common kinds of text. It only has to look right, not parse exactly. */
import { escapeHtml } from './encode.ts';

export type Language = 'json' | 'xml' | 'css' | 'js' | 'markdown';
const endings: Record<string, Language> = {
  json: 'json', xml: 'xml', svg: 'xml', html: 'xml', htm: 'xml', xhtml: 'xml', rss: 'xml', plist: 'xml', gpx: 'xml', svelte: 'xml', vue: 'xml',
  css: 'css', js: 'js', mjs: 'js', cjs: 'js', ts: 'js', jsx: 'js', tsx: 'js', md: 'markdown', markdown: 'markdown',
};
export const languageOf = (name: string): Language | null => endings[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? null;

/** A colored stretch: where it starts and ends, and its kind. */
type Mark = [number, number, 'note' | 'string' | 'number' | 'key' | 'name'];
type Rule = [RegExp, (m: RegExpExecArray, text: string) => Mark[]];
const one = (kind: Mark[2]) => (m: RegExpExecArray): Mark[] => [[m.index, m.index + m[0].length, kind]];

/** Attributes and their values inside one tag. */
function tag(m: RegExpExecArray): Mark[] {
  const all = m[0], start = /^<[!?/]?[^\s/>]*/.exec(all)![0], marks: Mark[] = [[m.index, m.index + start.length, 'key']];
  for (const a of all.slice(start.length).matchAll(/"[^"]*"|'[^']*'|([^\s=/>"'?]+)|[/?]?>/g)) {
    const from = m.index + start.length + a.index;
    marks.push([from, from + a[0].length, a[0].endsWith('>') ? 'key' : a[1] ? 'name' : 'string']);
  }
  return marks;
}

const rules: Record<Language, Rule> = {
  json: [/("(?:[^"\\\n]|\\.)*"?)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(?:true|false|null)\b/g, (m, text) => {
    const colon = /\s*:/y;
    colon.lastIndex = m.index + m[0].length;
    return one(m[1] ? (colon.test(text) ? 'name' : 'string') : m[2] ? 'number' : 'key')(m);
  }],
  xml: [/(<!--[\s\S]*?(?:-->|$))|<[!?/]?[\p{L}_](?:[^<>"']|"[^"]*"|'[^']*')*>?/gu, (m) => (m[1] ? one('note')(m) : tag(m))],
  css: [/(\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(@[\w-]+|!important)|((?<=[{;]\s{0,40})[\w-]+(?=\s*:))|(#[0-9a-fA-F]{3,8}\b|(?<![\w-])-?(?:\d*\.)?\d+(?:%|[a-z]+)?)/g,
    (m) => one(m[1] ? 'note' : m[2] ? 'string' : m[3] ? 'key' : m[4] ? 'name' : 'number')(m)],
  js: [/(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\[\s\S])*`?)|\b(abstract|as|async|await|break|case|catch|class|const|continue|default|delete|do|else|enum|export|extends|false|finally|for|from|function|if|implements|import|in|instanceof|interface|let|new|null|of|private|public|readonly|return|static|super|switch|this|throw|true|try|type|typeof|undefined|var|void|while|with|yield)\b|\b(\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?|0x[\da-fA-F_]+)\b/g,
    (m) => one(m[1] ? 'note' : m[2] ? 'string' : m[3] ? 'key' : 'number')(m)],
  markdown: [/(^ {0,3}(```+|~~~+)[\s\S]*?(?:^ {0,3}\2[^\n]*$|(?![\s\S])))|(^ {0,3}#{1,6} [^\n]*)|(`[^`\n]+`)|(^ {0,3}>[^\n]*)|(^ *(?:[-*+]|\d+[.)]) |\*\*[^*\n]+\*\*|__[^_\n]+__)|(!?\[[^[\]\n]*\]\([^()\n]*\))/gm,
    (m) => one(m[1] || m[4] ? 'string' : m[3] || m[6] ? 'key' : m[5] ? 'note' : 'name')(m)],
};

/** The text as HTML, one string for each line, with colored parts in spans named for their kind. */
export function colorLines(text: string, language: Language | null): string[] {
  const lines = [''];
  let at = 0;
  const add = (to: number, kind?: string) => {
    if (to <= at) return;
    const pieces = text.slice(at, to).split('\n');
    for (let i = 0; i < pieces.length; i++) {
      if (i) lines.push('');
      if (pieces[i]) lines[lines.length - 1] += kind ? `<span class="${kind}">${escapeHtml(pieces[i])}</span>` : escapeHtml(pieces[i]);
    }
    at = to;
  };
  if (language) {
    const [pattern, marks] = rules[language], found = new RegExp(pattern.source, pattern.flags);
    for (let m = found.exec(text); m; m = found.exec(text)) {
      for (const [from, to, kind] of marks(m, text)) { add(from); add(to, kind); }
      if (!m[0]) found.lastIndex++;
    }
  }
  add(text.length);
  return lines;
}
