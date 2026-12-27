import { describe, expect, it } from 'vitest';
import { colorLines } from '../../src/lib/highlight';
import { markdownPage, renderMarkdown } from '../../src/lib/markdown';

const md = renderMarkdown;
describe('Markdown', () => {
  it('renders the common blocks', () => {
    expect(md('# Hi there\n\nOne\ntwo  \nthree\n\n---')).toBe('<h1 id="md-hi-there">Hi there</h1>\n<p>One\ntwo<br>\nthree</p>\n<hr>');
    expect(md('- a\n- b\n  1. c\n\n3. d')).toBe('<ul>\n<li>a</li>\n<li>b\n<ol>\n<li>c</li>\n</ol></li>\n</ul>\n<ol start="3">\n<li>d</li>\n</ol>');
    expect(md('- [x] done\n- [ ] not')).toContain('<input type="checkbox" disabled checked> done');
    expect(md('> quoted\n> > more')).toBe('<blockquote>\n<p>quoted</p>\n<blockquote>\n<p>more</p>\n</blockquote>\n</blockquote>');
    expect(md('```js\nif (a < b) {}\n\n# no\n```\nafter')).toBe('<pre><code>if (a &lt; b) {}\n\n# no\n</code></pre>\n<p>after</p>');
    expect(md('| a | b |\n|:--|--:|\n| 1 \\| 2 | `x|y` |')).toBe('<table>\n<thead><tr><th>a</th><th style="text-align:right">b</th></tr></thead>\n<tbody>\n<tr><td>1 | 2</td><td style="text-align:right"><code>x|y</code></td></tr>\n</tbody>\n</table>');
  });
  it('renders the common marks', () => {
    expect(md('**bold** and *it* and ~~no~~ and `a*b` and snake_case_name \\*not\\*')).toBe('<p><strong>bold</strong> and <em>it</em> and <del>no</del> and <code>a*b</code> and snake_case_name *not*</p>');
    expect(md('[a **b**](https://x.org/?q=1&r=2 "t") <https://y.org> https://z.org/a.')).toBe('<p><a href="https://x.org/?q=1&amp;r=2" target="_blank" rel="noopener noreferrer">a <strong>b</strong></a> <a href="https://y.org" target="_blank" rel="noopener noreferrer">https://y.org</a> <a href="https://z.org/a" target="_blank" rel="noopener noreferrer">https://z.org/a</a>.</p>');
    expect(md('[up](#hi-there)')).toBe('<p><a href="#md-hi-there">up</a></p>');
  });
  it('never lets text become markup or script', () => {
    for (const bad of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<iframe src="https://x.org">', '# <b onclick="x()">', '```\n</code></pre><script>\n```']) {
      expect(md(bad)).not.toMatch(/<(script|img|iframe|b )/);
    }
    expect(md('[x](javascript:alert(1))')).not.toContain('href');
    expect(md('[x](JaVaScRiPt:alert(1)) [y](data:text/html,hi) [z](vbscript:a) [w](java\tscript:a)')).not.toContain('href');
    expect(md('[x](https://a.org/"onmouseover="alert(1))')).not.toContain('"onmouseover');
    expect(md('![a"><script>](x)')).not.toContain('<script');
  });
  it('never asks for a picture from outside', () => {
    for (const source of ['![cat](https://x.org/cat.png)', '![cat](//x.org/cat.png)', '![cat](cat.png)', '![cat](data:image/svg+xml;base64,AAAA)', '[![cat](https://x.org/c.png)](https://x.org)']) {
      expect(md(source)).not.toContain('<img');
      expect(md(source)).toContain('cat');
    }
    expect(md('![dot](data:image/png;base64,iVBORw0KGgo=)')).toBe('<p><img src="data:image/png;base64,iVBORw0KGgo=" alt="dot"></p>');
  });
  it('stays quick on awkward text', () => {
    const start = process.cpuUsage(); // not the clock, which also counts other programs
    for (const text of ['*a '.repeat(20_000), '['.repeat(50_000), '`'.repeat(1) + 'a'.repeat(50_000), '>'.repeat(5000), '- '.repeat(5000), '![a]('.repeat(10_000)]) md(text);
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(2000);
  });
  it('makes a whole page that fetches nothing', () => {
    const page = markdownPage('# A <title>', 'notes.md');
    expect(page).toContain('<title>A &lt;title&gt;</title>');
    expect(page).toContain("default-src 'none'");
    expect(page.startsWith('<!doctype html>')).toBe(true);
  });
});
describe('Markdown and colors on long runs', () => {
  it('stays quick with very long runs of spaces and brackets', () => {
    const start = process.cpuUsage(); // not the clock, which also counts other programs
    md(`a${' '.repeat(100_000)}b`);
    md(`# a${' '.repeat(100_000)}b`);
    markdownPage(`# a${' '.repeat(100_000)}b`, 'x');
    colorLines('['.repeat(200_000), 'markdown');
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(1000);
    expect(md('## Title ##')).toBe('<h2 id="md-title">Title</h2>');
    expect(md('# C#')).toBe('<h1 id="md-c">C#</h1>');
  });
});
