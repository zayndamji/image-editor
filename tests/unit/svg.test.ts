import { describe, expect, it } from 'vitest';
import { editSvg, svgInfo } from '../../src/lib/svg';

const ns = 'xmlns="http://www.w3.org/2000/svg"';
const wrap = (inner: string, attrs = 'width="100" height="50"') => `<svg ${ns} ${attrs}>${inner}</svg>`;
const clean = (inner: string, attrs?: string) => editSvg(wrap(inner, attrs)).text;

describe('cleaning an SVG', () => {
  it('removes scripts and everything that could run', () => {
    for (const bad of [
      '<script>alert(1)</script>', '<script href="x.js"/>', '<SCRIPT>a</SCRIPT>', '<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>',
      '<rect onload="alert(1)" ONCLICK="alert(2)"/>', '<a href="javascript:alert(1)"><text>x</text></a>', '<a xlink:href="&#x6a;avascript:alert(1)"/>',
      '<a href=" \tjava\nscript:alert(1)"/>', '<set attributeName="href" to="javascript:alert(1)"/>', '<animate attributeName="xlink:href" values="#a;javascript:alert(1)"/>',
      '<foreignObject><iframe xmlns="http://www.w3.org/1999/xhtml" src="javascript:alert(1)"/></foreignObject>',
      '<g xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></g>',
      '<h:img xmlns:h="http://www.w3.org/1999/xhtml" src="http://x.test/a"/>', '<a z:href="javascript:alert(1)" xmlns:z="http://www.w3.org/1999/xlink"/>',
    ]) expect(clean(bad), bad).not.toMatch(/script|alert|onload|onclick|onerror|iframe|1999\/xhtml/i);
  });
  it('removes every link to outside, however it is written', () => {
    for (const bad of [
      '<image href="http://x.test/a.png"/>', '<image xlink:href="//x.test/a.png"/>', '<image href="other.png"/>', '<use href="sprite.svg#a"/>',
      '<image href="data:image/svg+xml;base64,PHN2Zz4="/>', '<rect fill="url(http://x.test/a#b)"/>', '<rect style="fill:url(&quot;//x.test&quot;)"/>',
      '<style>@import "http://x.test/a.css";</style>', '<style>@\\69mport url(http://x.test/a.css);</style>', '<style>rect{fill:u\\72l(http://x.test/x)}</style>',
      '<style>/* a */@font-face{src:url( \'http://x.test/f\' )}</style>', '<style>rect{background:image-set("http://x.test/x" 1x)}</style>', '<style><![CDATA[rect{fill:url(http://x.test/x)}]]></style>',
      '<style>rect{fill:url(http://x.test/x</style>', '<rect filter="url( x.svg#f )"/>', '<feImage href="http://x.test/a"/>',
      '<?xml-stylesheet href="http://x.test/a.css"?><rect/>',
    ]) expect(clean(bad), bad).not.toMatch(/x\.test|sprite\.svg|x\.svg|other\.png|PHN2/);
  });
  it('keeps what stays inside the file', () => {
    const kept = '<defs><linearGradient id="a"><stop offset="0" stop-color="#ff0000"/></linearGradient></defs><rect fill="url(#a)"/><use xlink:href="#a"/><image href="data:image/png;base64,AAAA"/><text xml:space="preserve">a  &lt;b&gt; &amp; </text><style>.a{fill:url(#a)}</style>';
    const out = clean(kept);
    for (const part of ['url(#a)', 'xlink:href="#a"', 'data:image/png;base64,AAAA', 'a  &lt;b&gt; &amp; ', '.a{fill:url(#a)}', 'xmlns:xlink=']) expect(out).toContain(part);
  });
  it('drops editor data, comments and empty groups, and counts what was unsafe', () => {
    const made = editSvg(`<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><!-- made by --><svg ${ns} xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:version="1" width="10" height="10">
      <metadata><rdf:RDF xmlns:rdf="x">secret</rdf:RDF></metadata>
      <sodipodi:namedview xmlns:sodipodi="s"/>
      <g inkscape:label="l"><g></g></g>
      <rect width="1" height="1" onclick="x()"/><script/>
    </svg>`);
    expect(made.text).toBe(`<svg ${ns} width="10" height="10"><rect width="1" height="1"/></svg>`);
    expect(made.unsafe).toBe(2);
  });
  it('gives a plain error for what is not an SVG', () => {
    for (const bad of ['', 'hello', '<html></html>', '<svg><g></svg>', '<svg', '<svg a=1></svg>', `<svg ${ns}>&unknown;</svg>`, `<svg ${ns}/><svg/>`, `<svg ${ns}>${'<g>'.repeat(5000)}`, `<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg ${ns}><text>&a;</text></svg>`]) expect(() => editSvg(bad), bad.slice(0, 40)).toThrow(/SVG/);
  });
});

describe('colors of an SVG', () => {
  const art = wrap('<rect fill="red" stroke="#0F0"/><circle style="fill: rgb(255, 0, 0); stroke:none"/><style>.b{fill:#00f8;color:hsl(0,0%,100%)}</style><path fill="url(#x)" stroke="currentColor"/>');
  it('lists each color once with how often it is used', () => {
    expect(svgInfo(art).colors).toEqual([{ color: '#ff0000', count: 2 }, { color: '#00ff00', count: 1 }, { color: '#0000ff', count: 1 }, { color: '#ffffff', count: 1 }]);
  });
  it('changes a color everywhere it is written, and keeps its see-through part', () => {
    const out = editSvg(art, { colors: { '#ff0000': '#123456', '#0000ff': '#abcdef' } }).text;
    expect(out.match(/#123456/g)).toHaveLength(2);
    expect(out).toContain('fill:#abcdef88');
    expect(out).toContain('stroke="#0F0"');
  });
  it('gives a color to shapes that have none', () => {
    expect(editSvg(wrap('<rect/>'), { fill: '#ff00ff' }).text).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" fill="#ff00ff">');
  });
});

describe('the size of an SVG', () => {
  it('is read from width and height, or from the view box', () => {
    expect(svgInfo(wrap('', 'width="100" height="50px"')).size).toEqual({ w: 100, h: 50 });
    expect(svgInfo(wrap('', 'viewBox="0 0 24 12"')).size).toEqual({ w: 24, h: 12 });
    expect(svgInfo(wrap('', 'width="100%" viewBox="0,0,8,9"')).size).toEqual({ w: 8, h: 9 });
    expect(svgInfo(wrap('', 'width="1in" height="2in"')).size).toEqual({ w: 96, h: 192 });
  });
  it('is changed without cutting the drawing off', () => {
    expect(editSvg(wrap(''), { size: { w: 400, h: 200 } }).text).toContain('width="400" height="200" viewBox="0 0 100 50"');
    expect(editSvg(wrap('', 'viewBox="1 2 3 4"'), { size: { w: 30, h: 40 } }).text).toContain('viewBox="1 2 3 4" width="30" height="40"');
  });
});
