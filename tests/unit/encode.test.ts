import { describe, expect, it } from 'vitest';
import { decode, encode, hashes, placeholder } from '../../src/lib/encode';

describe('encode and decode', () => {
  it('handles Base64 as UTF-8', () => {
    expect(encode('héllo 👋', 'base64')).toBe('aMOpbGxvIPCfkYs=');
    expect(decode('aMOpbGxv\nIPCfkYs', 'base64')).toBe('héllo 👋');
    expect(decode('Pz8_', 'base64')).toBe('???');
    expect(encode('a'.repeat(100_000), 'base64')).toHaveLength(133_336);
    expect(() => decode('not base64!', 'base64')).toThrow('not Base64');
    expect(() => decode('/w==', 'base64')).toThrow('not text');
  });
  it('handles URL and HTML', () => {
    expect(encode('a b&c=é/?', 'url')).toBe('a%20b%26c%3D%C3%A9%2F%3F');
    expect(decode('a%20b+c%C3%A9', 'url')).toBe('a b+cé');
    expect(() => decode('100%', 'url')).toThrow('%');
    expect(encode('<a href="x">\'&</a>', 'html')).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;');
    expect(decode('&lt;p&gt; &amp;amp; &eacute;&nbsp;&#233;&#x1F44B; &mdash; &bogus; &#x110000;', 'html')).toBe('<p> &amp; é\u00a0é👋 — &bogus; &#x110000;');
  });
  it('hashes bytes', async () => {
    const [one, two, five] = await hashes(new TextEncoder().encode('abc'));
    expect(one).toEqual(['SHA-1', 'a9993e364706816aba3e25717850c26c9cd0d89d']);
    expect(two[1]).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(five[1]).toHaveLength(128);
  });
  it('writes placeholder text', () => {
    const made = placeholder(3);
    expect(made.split('\n\n')).toHaveLength(3);
    expect(made.startsWith('Lorem ipsum dolor sit amet')).toBe(true);
    expect(placeholder(3)).toBe(made);
  });
});
