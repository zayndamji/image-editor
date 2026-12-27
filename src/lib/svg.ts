/**
 * Cleans up, recolors and resizes SVG while keeping it SVG. It has its own small XML reader, so it runs anywhere.
 * What could run or reach outside the file is always removed: only known SVG elements are kept.
 */
interface Node { name: string; attrs: [string, string][]; children: (Node | string)[] }

const bad = (why = 'it is not well formed') => new Error(`This SVG could not be read: ${why}.`);
export const LARGEST_SVG = 10e6;

const named: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&([^;&]{0,32});?/g, (all, e: string) => {
  if (!all.endsWith(';')) throw bad();
  if (e[0] === '#') {
    const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    if (n > 0 && n <= 0x10ffff) return String.fromCodePoint(n);
  } else if (Object.hasOwn(named, e)) return named[e];
  throw bad('it uses definitions of its own, which are not supported');
});

function parse(text: string): Node {
  if (text.length > LARGEST_SVG) throw bad('it is larger than 10 MB');
  const open: Node[] = [];
  let root: Node | null = null, at = 0, count = 0;
  const until = (end: string, from: number) => { const i = text.indexOf(end, from); if (i < 0) throw bad(); return i; };
  const tag = /<([^\s/>"'<=]+)((?:\s+[^\s/>"'<=]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  while (at < text.length) {
    if (text[at] !== '<') {
      const end = text.indexOf('<', at), piece = text.slice(at, end < 0 ? text.length : end);
      if (open.length) open.at(-1)!.children.push(unescape(piece));
      else if (piece.replace(/^\uFEFF/, '').trim()) throw bad();
      at += piece.length;
    } else if (text.startsWith('<!--', at)) at = until('-->', at + 4) + 3;
    else if (text.startsWith('<?', at)) at = until('?>', at + 2) + 2;
    else if (text.startsWith('<![CDATA[', at)) {
      const end = until(']]>', at + 9);
      if (!open.length) throw bad();
      open.at(-1)!.children.push(text.slice(at + 9, end));
      at = end + 3;
    } else if (text.startsWith('<!', at)) { // the document type, perhaps with a list in brackets; it is thrown away
      const bracket = text.indexOf('[', at), end = until('>', at);
      at = bracket >= 0 && bracket < end ? until('>', until(']', bracket)) + 1 : end + 1;
    } else if (text[at + 1] === '/') {
      const end = until('>', at), name = text.slice(at + 2, end).trim();
      if (open.pop()?.name !== name) throw bad();
      at = end + 1;
    } else {
      tag.lastIndex = at;
      const found = tag.exec(text);
      if (!found || ++count > 200_000 || open.length > 200) throw bad(found ? 'it has too many parts' : undefined);
      const attrs = [...found[2].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((a): [string, string] => [a[1], unescape(a[2] ?? a[3])]);
      const node: Node = { name: found[1], attrs, children: [] };
      if (open.length) open.at(-1)!.children.push(node);
      else if (root) throw bad();
      else root = node;
      if (!found[3]) open.push(node);
      at = tag.lastIndex;
    }
  }
  if (!root || open.length || !/^(svg:)?svg$/.test(root.name)) throw bad(root ? undefined : 'there is no picture in it');
  return root;
}

const known = new Set(('svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath image marker mask clipPath pattern linearGradient radialGradient stop style switch view a '
  + 'filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence '
  + 'animate animateMotion animateTransform set mpath').split(' '));
const xlink = 'http://www.w3.org/1999/xlink', svgSpace = 'http://www.w3.org/2000/svg';

/** CSS with everything taken out that would fetch from somewhere. */
function safeCss(css: string): string {
  let out = css.replace(/\/\*[\s\S]*?(\*\/|$)/g, ' ');
  // Escapes can spell any word, so they are written out before looking.
  out = out.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (_, hex: string, one: string) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : one === '\n' ? '' : one));
  return out.replace(/@import[^;]*(;|$)/gi, '')
    .replace(/url\(\s*(?!\s*["']?(#|data:(image\/(png|jpeg|gif|webp)|font\/)))("[^"]*"|'[^']*'|[^)]*)(\)|$)/gi, 'none')
    .replace(/(-webkit-)?\b(image-set|cross-fade|image|src|element)\((?:[^()"']|"[^"]*"|'[^']*'|\((?:[^()"']|"[^"]*"|'[^']*')*\))*(\)|$)/gi, 'none');
}
const inside = (v: string) => /^\s*#/.test(v) || /^\s*data:image\/(png|jpeg|gif|webp)[;,]/i.test(v);

interface Tally { unsafe: number }
function cleanNode(node: Node, tally: Tally): Node | null {
  const name = node.name.replace(/^svg:/, '');
  if (!known.has(name)) {
    if (/script|foreignObject|iframe|object|embed|:img$/i.test(node.name)) tally.unsafe++;
    return null;
  }
  const attrs: [string, string][] = [];
  for (const [key, value] of node.attrs) {
    const lower = key.toLowerCase(), plain = value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
    if (lower.startsWith('on') || /^(javascript|vbscript):/.test(plain)) { tally.unsafe++; continue; }
    if (key === 'xmlns' || key.startsWith('xmlns:')) {
      if (key === 'xmlns:xlink' && value === xlink) attrs.push([key, value]);
      else if (value === 'http://www.w3.org/1999/xhtml') tally.unsafe++;
      continue;
    }
    if (key === 'href' || key === 'xlink:href') {
      if (inside(value) && (name !== 'use' || value.trim().startsWith('#'))) attrs.push([key, value]); else tally.unsafe++;
      continue;
    }
    // Other prefixes belong to the program that made the file.
    if (key.includes(':') && key !== 'xml:space' && key !== 'xml:lang') continue;
    if (/url|image|src|element|@|\\/i.test(value) && !(key === 'id' || key === 'class')) {
      const safe = safeCss(value);
      if (safe !== value && /url\(|@import|\\/i.test(value)) tally.unsafe++;
      attrs.push([key, safe]);
    } else attrs.push([key, value]);
  }
  // An animation must not turn a safe link into another.
  if (/^(animate|set)/.test(name) && attrs.some(([k, v]) => k === 'attributeName' && /href|^on/i.test(v.trim()))) { tally.unsafe++; return null; }
  const children: Node['children'] = [];
  if (name === 'style') {
    const css = node.children.filter((c): c is string => typeof c === 'string').join(''), safe = safeCss(css);
    if (/url|@import|\\/i.test(css) && safe !== css) tally.unsafe++;
    children.push(safe);
  } else {
    const written = ['text', 'tspan', 'textPath', 'title', 'desc', 'a'].includes(name);
    for (const child of node.children) {
      if (typeof child === 'string') { if (written && (child.trim() || name !== 'a')) children.push(child); }
      else { const made = cleanNode(child, tally); if (made) children.push(made); }
    }
  }
  // Groups and definitions with nothing in them, and nothing that refers to them.
  if ((name === 'g' || name === 'defs') && !children.length && !attrs.some(([k]) => k === 'id')) return null;
  return { name, attrs, children };
}

function cleaned(text: string) {
  const tally: Tally = { unsafe: 0 }, root = cleanNode(parse(text), tally)!;
  const usesXlink = (n: Node): boolean => n.attrs.some(([k]) => k === 'xlink:href') || n.children.some((c) => typeof c !== 'string' && usesXlink(c));
  root.attrs = root.attrs.filter(([k]) => k !== 'xmlns' && k !== 'xmlns:xlink');
  root.attrs.unshift(['xmlns', svgSpace], ...(usesXlink(root) ? [['xmlns:xlink', xlink] as [string, string]] : []));
  return { root, unsafe: tally.unsafe };
}

const get = (n: Node, key: string) => n.attrs.find(([k]) => k === key)?.[1];
function set(n: Node, key: string, value: string) {
  const found = n.attrs.find(([k]) => k === key);
  if (found) found[1] = value; else n.attrs.push([key, value]);
}

const names = Object.fromEntries(('aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32').split(' ').map((p) => p.split(':') as [string, string]));

const hex = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
/** A color as "#rrggbb" and its see-through part as two hex digits, or null when this is not a plain color. */
function color(value: string): { rgb: string; alpha: string } | null {
  const v = value.trim().toLowerCase();
  if (Object.hasOwn(names, v)) return { rgb: `#${names[v]}`, alpha: '' };
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (m) {
    const d = m[1].length < 6 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return { rgb: `#${d.slice(0, 6)}`, alpha: d.slice(6) };
  }
  m = /^(rgb|hsl)a?\(([^)]*)\)$/.exec(v);
  if (!m) return null;
  const parts = m[2].split(/[\s,/]+/).filter(Boolean), n = parts.map((p) => parseFloat(p));
  if (parts.length < 3 || n.some(Number.isNaN)) return null;
  const alpha = parts.length > 3 ? hex(n[3] * (parts[3].endsWith('%') ? 2.55 : 255)) : '';
  if (m[1] === 'rgb') return { rgb: `#${[0, 1, 2].map((i) => hex(n[i] * (parts[i].endsWith('%') ? 2.55 : 1))).join('')}`, alpha };
  const [h, s, l] = [((n[0] % 360) + 360) % 360, n[1] / 100, n[2] / 100], a = s * Math.min(l, 1 - l);
  const channel = (k: number) => { const x = (k + h / 30) % 12; return hex(255 * (l - a * Math.max(-1, Math.min(x - 3, 9 - x, 1)))); };
  return { rgb: `#${channel(0)}${channel(8)}${channel(4)}`, alpha };
}

const colored = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color'];
const declaration = /((?:^|[;{\s])(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*:\s*)([^;}!]*[^;}!\s])/gi;

/** Calls `change` with every place a color is written, and writes what it returns. */
function eachColor(n: Node, change: (value: string) => string) {
  for (const a of n.attrs) {
    if (colored.includes(a[0])) a[1] = change(a[1]);
    else if (a[0] === 'style') a[1] = a[1].replace(declaration, (_, before: string, value: string) => before + change(value));
  }
  if (n.name === 'style') n.children = n.children.map((c) => (c as string).replace(declaration, (_, before: string, value: string) => before + change(value)));
  for (const c of n.children) if (typeof c !== 'string') eachColor(c, change);
}

/** Lengths in SVG, in pixels. Percentages and unknown units give null. */
function length(v: string | undefined): number | null {
  const m = /^\s*([\d.]+(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i.exec(v ?? '');
  const n = m ? Number(m[1]) * ({ px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[(m[2] ?? 'px').toLowerCase()] ?? 1) : 0;
  return n > 0 && Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}
function sizeOf(root: Node) {
  const box = get(root, 'viewBox')?.trim().split(/[\s,]+/).map(Number), view = box?.length === 4 && box[2] > 0 && box[3] > 0 ? { w: box[2], h: box[3] } : null;
  const w = length(get(root, 'width')), h = length(get(root, 'height'));
  if (w && h) return { w, h };
  if (view) return w ? { w, h: (w * view.h) / view.w } : h ? { w: (h * view.w) / view.h, h } : view;
  return { w: w ?? 300, h: h ?? 150 };
}

function write(n: Node | string): string {
  const text = (s: string) => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
  if (typeof n === 'string') return text(n);
  const attrs = n.attrs.map(([k, v]) => ` ${k}="${text(v).replace(/"/g, '&quot;').replace(/[\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`)}"`).join('');
  return n.children.length ? `<${n.name}${attrs}>${n.children.map(write).join('')}</${n.name}>` : `<${n.name}${attrs}/>`;
}

export interface SvgEdits {
  /** Colors to change, each as "#rrggbb". */
  colors?: Record<string, string>;
  /** For shapes that name no color, which are black otherwise. */
  fill?: string;
  size?: { w: number; h: number };
}
export interface SvgInfo { colors: { color: string; count: number }[]; size: { w: number; h: number }; /** Whether shapes without a color can be given one. */ plain: boolean }

function info(root: Node): SvgInfo {
  const counts = new Map<string, number>();
  eachColor(root, (value) => {
    const c = color(value);
    if (c) counts.set(c.rgb, (counts.get(c.rgb) ?? 0) + 1);
    return value;
  });
  return { colors: [...counts].map(([c, count]) => ({ color: c, count })).sort((a, b) => b.count - a.count), size: sizeOf(root), plain: get(root, 'fill') === undefined };
}
export const svgInfo = (text: string): SvgInfo => info(cleaned(text).root);

/** The cleaned file with these changes, what it holds (before them), and how many unsafe things were taken out. */
export function editSvg(text: string, edits: SvgEdits = {}): SvgInfo & { text: string; unsafe: number } {
  const { root, unsafe } = cleaned(text), was = info(root);
  const { colors, fill, size } = edits;
  if (colors && Object.keys(colors).length) eachColor(root, (value) => {
    const c = color(value), to = c && colors[c.rgb];
    return to ? to + c.alpha : value;
  });
  if (fill && was.plain) set(root, 'fill', fill);
  if (size) {
    if (get(root, 'viewBox') === undefined) set(root, 'viewBox', `0 0 ${was.size.w} ${was.size.h}`);
    // Kept in this order so that the file reads width, height, view box.
    const box = get(root, 'viewBox')!, had = get(root, 'width') !== undefined;
    set(root, 'width', String(size.w));
    set(root, 'height', String(size.h));
    if (had) { root.attrs = root.attrs.filter(([k]) => k !== 'viewBox'); root.attrs.splice(root.attrs.findIndex(([k]) => k === 'height') + 1, 0, ['viewBox', box]); }
  }
  return { ...was, text: write(root), unsafe };
}
