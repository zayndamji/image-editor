import { describe, expect, it } from 'vitest';
import { colorLines, languageOf } from '../../src/lib/highlight';
import { packDraft, unpackDraft } from '../../src/lib/draft';
import { lineAt } from '../../src/lib/text';

describe('syntax colors', () => {
  it('knows a language by the file name', () => {
    expect(['a.json', 'a.svg', 'a.HTML', 'a.css', 'a.ts', 'a.md', 'a.txt'].map(languageOf)).toEqual(['json', 'xml', 'xml', 'css', 'js', 'markdown', null]);
  });
  it('escapes everything and keeps one piece per line', () => {
    expect(colorLines('<b>&\n\n', null)).toEqual(['&lt;b&gt;&amp;', '', '']);
    expect(colorLines('{"a": "<x>", "b": 1}', 'json')[0]).toBe('{<span class="name">&quot;a&quot;</span>: <span class="string">&quot;&lt;x&gt;&quot;</span>, <span class="name">&quot;b&quot;</span>: <span class="number">1</span>}');
    expect(colorLines('/* a\nb */ let x', 'js')).toEqual(['<span class="note">/* a</span>', '<span class="note">b */</span> <span class="key">let</span> x']);
    expect(colorLines('<a href="u">it\'s</a>', 'xml')[0]).toBe('<span class="key">&lt;a</span> <span class="name">href</span>=<span class="string">&quot;u&quot;</span><span class="key">&gt;</span>it&#39;s<span class="key">&lt;/a</span><span class="key">&gt;</span>');
  });
  it('keeps every character in every language', () => {
    const text = '# T\n<!-- x\n"a\' `b` /* c */ // d\n@media { a: #fff 2px; }\n```\nz';
    for (const language of ['json', 'xml', 'css', 'js', 'markdown'] as const) {
      const plain = colorLines(text, language).join('\n').replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      expect(plain).toBe(text);
    }
  });
});
describe('lines and drafts', () => {
  it('finds a line by its number', () => {
    expect(lineAt('one\ntwo\nthree', 2)).toEqual([4, 7]);
    expect(lineAt('one\ntwo', 99)).toEqual([4, 7]);
    expect(lineAt('one', 0)).toEqual([0, 3]);
    expect(lineAt('a\n\nb', 2)).toEqual([2, 2]);
  });
  it('reads back a draft and ignores anything else', () => {
    const draft = { name: 'a.txt', text: 'hi', eol: '\r\n' as const, changed: true };
    expect(unpackDraft(packDraft(draft))).toEqual(draft);
    for (const bad of [null, '', 'x', '{}', '{"name":1,"text":"a"}']) expect(unpackDraft(bad)).toBeNull();
  });
});
