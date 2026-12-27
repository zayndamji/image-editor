/**
 * A small Markdown renderer that is safe on any text. Every character of the source is escaped, so HTML in it
 * shows as written. The only tags are the ones made here, and the only pictures are ones held in the text itself.
 */
import { escapeHtml } from './encode.ts';

const deepest = 16;
const safeLink = (url: string) => {
  // Browsers ignore tabs and line breaks inside a scheme.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/[\u0000-\u0020]/g, ''));
  return !scheme || /^(https?|mailto)$/i.test(scheme[1]);
};
const anchor = (url: string, inner: string) => (url.startsWith('#') ? `<a href="#md-${escapeHtml(url.slice(1).replace(/^md-/, ''))}">${inner}</a>`
  : `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`);
const linked = (url: string, inner: string) => (safeLink(url) && url ? anchor(url, inner) : inner);
function picture(url: string, alt: string) {
  if (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(url)) return `<img src="${url}" alt="${escapeHtml(alt)}">`;
  // Never loaded. A link the person can choose to follow takes its place.
  return linked(url, `[picture${alt ? `: ${escapeHtml(alt)}` : ''}]`);
}

/** `[label](url "title")` starting at the bracket, or nothing. Looks only so far, to stay quick. */
function bracketed(s: string, from: number): { label: string; url: string; end: number } | null {
  let depth = 0, i = from;
  for (; i < s.length && i < from + 1000; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '[') depth++;
    else if (s[i] === ']' && !--depth) break;
  }
  if (s[i] !== ']' || s[i + 1] !== '(') return null;
  const label = s.slice(from + 1, i);
  let parens = 0, j = i + 2;
  // Pictures held in the text can be long.
  const reach = s.startsWith('data:', j) ? s.length : j + 2000;
  for (; j < s.length && j < reach; j++) {
    if (s[j] === '(') parens++;
    else if (s[j] === ')') { if (!parens) break; parens--; } else if (s[j] === '\n') return null;
  }
  if (s[j] !== ')') return null;
  const url = s.slice(i + 2, j).trim().replace(/\s+("[^"]*"|'[^']*')$/, '').replace(/^<(.*)>$/, '$1');
  return { label, url, end: j + 1 };
}

const special = /\\[\\`*_{}[\]()#+\-.!~|<>]|`+|\*\*|__|~~|[*_]|!?\[|<(?:https?:\/\/|mailto:)[^\s<>]*>|https?:\/\/[^\s<>]+|(?<! ) {2,}\n|\\\n/g;
const word = /[\p{L}\p{N}]/u;
const marks: Record<string, string> = { '**': 'strong', __: 'strong', '*': 'em', _: 'em', '~~': 'del' };

/** Bold, links and the other marks inside one block. */
function inline(s: string, depth = 0, inLink = false): string {
  if (depth > deepest) return escapeHtml(s);
  const found = new RegExp(special.source, 'g'), unclosed = new Set<string>();
  let out = '', plain = 0;
  for (let m = found.exec(s); m; m = found.exec(s)) {
    const token = m[0], at = m.index;
    let made: string | null = null, end = at + token.length;
    if (token === '\\\n' || token.startsWith('  ')) made = '<br>\n';
    else if (token[0] === '\\') made = escapeHtml(token[1]);
    else if (token[0] === '`') {
      if (!unclosed.has(token)) {
        let close = s.indexOf(token, end);
        while (close >= 0 && (s[close + token.length] === '`' || s[close - 1] === '`')) close = s.indexOf(token, close + token.length + 1);
        if (close < 0) unclosed.add(token);
        else { made = `<code>${escapeHtml(s.slice(end, close).replace(/\n/g, ' ').replace(/^ (.*) $/, '$1'))}</code>`; end = close + token.length; }
      }
    } else if (token[0] === '<') made = anchor(token.slice(1, -1), escapeHtml(token.slice(1, -1)));
    else if (token.startsWith('http')) {
      const url = token.replace(/[.,:;!?'")\]*_~]+$/, '');
      made = inLink ? escapeHtml(url) : anchor(url, escapeHtml(url));
      end = at + url.length;
    } else if (token.endsWith('[')) {
      const link = bracketed(s, end - 1);
      if (link && token === '![') { made = picture(link.url, link.label); end = link.end; } else if (link && !inLink) { made = linked(link.url, inline(link.label, depth + 1, true)); end = link.end; }
    } else if (s[end] && !/\s/.test(s[end]) && !(token.includes('_') && word.test(s[at - 1] ?? '')) && !unclosed.has(token)) {
      let close = s.indexOf(token, end + 1);
      // The closing mark touches the word before it, and isn't part of a longer run of marks or of a word.
      while (close >= 0 && (/\s/.test(s[close - 1]) || (token.length === 1 && (s[close + 1] === token || s[close - 1] === token)) || (token.includes('_') && word.test(s[close + token.length] ?? '')))) close = s.indexOf(token, close + token.length);
      if (close < 0) unclosed.add(token);
      else { made = `<${marks[token]}>${inline(s.slice(end, close), depth + 1, inLink)}</${marks[token]}>`; end = close + token.length; }
    }
    if (made === null) continue;
    out += escapeHtml(s.slice(plain, at)) + made;
    plain = found.lastIndex = end;
  }
  return out + escapeHtml(s.slice(plain));
}

const fence = /^ {0,3}(```+|~~~+)/, heading = /^ {0,3}(#{1,6})(?=\s|$)/, rule = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/, quote = /^ {0,3}> ?/;
const item = /^( *)([-*+]|\d{1,9}[.)])( +|$)(.*)$/, divider = /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
/** The words of a heading, without the marks that may close it. */
const headingText = (line: string, marks: string) => line.slice(line.indexOf(marks) + marks.length).trim().replace(/(^|(?<=\s))#+$/, '').trimEnd();
const slug = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
function cells(line: string) {
  const found = line.trim().replace(/^\|/, '').match(/(?:`[^`]*`|\\.|[^|\\`]|`)*\|?/g)!.filter(Boolean);
  return found.map((c) => c.replace(/\|$/, '').trim().replace(/\\\|/g, '|'));
}

function blocks(lines: string[], depth: number): string {
  if (depth > deepest) return `<p>${escapeHtml(lines.join('\n'))}</p>`;
  const out: string[] = [];
  const starts = (line: string) => fence.test(line) || heading.test(line) || rule.test(line) || quote.test(line) || item.test(line);
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    let m: RegExpExecArray | null;
    if (!line.trim()) i++;
    else if ((m = fence.exec(line))) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) code.push(lines[i]);
      i++;
      out.push(`<pre><code>${escapeHtml(code.map((l) => `${l}\n`).join(''))}</code></pre>`);
    } else if ((m = heading.exec(line))) {
      const text = headingText(line, m[1]);
      out.push(`<h${m[1].length} id="md-${slug(text)}">${inline(text)}</h${m[1].length}>`);
      i++;
    } else if (rule.test(line)) { out.push('<hr>'); i++; }
    else if (quote.test(line)) {
      const inside: string[] = [];
      for (; i < lines.length && quote.test(lines[i]); i++) inside.push(lines[i].replace(quote, ''));
      out.push(`<blockquote>\n${blocks(inside, depth + 1)}\n</blockquote>`);
    } else if ((m = item.exec(line))) {
      const indent = m[1].length, ordered = /\d/.test(m[2]), first = parseInt(m[2], 10), items: string[] = [];
      while (i < lines.length && (m = item.exec(lines[i])) && m[1].length === indent && /\d/.test(m[2]) === ordered) {
        const width = indent + m[2].length + 1, inside = [m[4]];
        for (i++; i < lines.length; i++) {
          const next = lines[i], lead = next.length - next.trimStart().length;
          if (!next.trim()) { if (lines[i + 1]?.startsWith(' '.repeat(indent + 2))) inside.push(''); else break; } else if (lead > indent) inside.push(next.slice(Math.min(lead, width))); else break;
        }
        const task = /^\[([ xX])\] /.exec(inside[0]);
        if (task) inside[0] = inside[0].slice(4);
        let body = blocks(inside, depth + 1);
        // A list item on one paragraph needs no paragraph of its own.
        body = body.replace(/^<p>([\s\S]*?)<\/p>/, '$1');
        items.push(`<li${task ? ' class="task"' : ''}>${task ? `<input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}> ` : ''}${body}</li>`);
        // A blank line between items doesn't end the list.
        if (!lines[i]?.trim() && item.exec(lines[i + 1] ?? '')?.[1].length === indent && /^ *\d/.test(lines[i + 1]) === ordered) i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}${ordered && first !== 1 ? ` start="${first}"` : ''}>\n${items.join('\n')}\n</${tag}>`);
    } else if (line.includes('|') && divider.test(lines[i + 1] ?? '') && lines[i + 1].includes('-')) {
      const sides = cells(lines[i + 1]).map((c) => (c.endsWith(':') ? (c.startsWith(':') ? 'center' : 'right') : ''));
      const row = (text: string, tag: string) => `<tr>${cells(text).map((c, n) => `<${tag}${sides[n] ? ` style="text-align:${sides[n]}"` : ''}>${inline(c)}</${tag}>`).join('')}</tr>`;
      const body: string[] = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) body.push(row(lines[i], 'td'));
      out.push(`<table>\n<thead>${row(line, 'th')}</thead>\n<tbody>\n${body.join('\n')}\n</tbody>\n</table>`);
    } else {
      const text = [line];
      for (i++; i < lines.length && lines[i].trim() && !starts(lines[i]); i++) text.push(lines[i]);
      out.push(`<p>${inline(text.map((l) => l.trimStart()).join('\n').trimEnd())}</p>`);
    }
  }
  return out.join('\n');
}

export const renderMarkdown = (text: string) => blocks(text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), 0);

const style = 'body{max-width:44rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui,sans-serif;color-scheme:light dark}pre{overflow:auto;padding:12px;border:1px solid #8886}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em}'
  + 'blockquote{margin:0;padding-left:1rem;border-left:3px solid #8886}table{border-collapse:collapse}li.task{list-style:none}li.task>input{margin:0 .4em 0 -1.4em}th,td{border:1px solid #8886;padding:4px 10px}img{max-width:100%}';
/** A whole HTML file, which fetches nothing when opened. */
export function markdownPage(text: string, name: string) {
  const first = /^#{1,6}(?=\s).*$/m.exec(text)?.[0];
  const title = (first && headingText(first, /^#+/.exec(first)![0])) || name;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n<style>${style}</style>\n</head>\n<body>\n${renderMarkdown(text)}\n</body>\n</html>\n`;
}
