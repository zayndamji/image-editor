import { correction, generate, mode } from 'lean-qr';

/** A code as dark boxes on a grid of modules, the margin that readers need included. */
export interface Drawing { w: number; h: number; cells: [number, number, number, number][]; labels: { text: string; x: number; y: number; size: number }[] }
export type Level = 'L' | 'M' | 'Q' | 'H';

export function qr(text: string, level: Level): Drawing {
  if (!text) throw new Error('Type something to put in the code.');
  let code;
  // Said to be UTF-8 when it isn't plain ASCII. The library's own mix of modes garbles Japanese after that mark.
  const data = /^[\x00-\x7f]*$/.test(text) ? text : mode.multi(mode.eci(26), mode.utf8(text));
  try { code = generate(data, { minCorrectionLevel: correction[level], maxCorrectionLevel: correction[level] }); } catch { throw new Error('This is too long for a QR code. Shorten it, or choose less error correction.'); }
  const margin = 4, cells: Drawing['cells'] = [];
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) {
      if (!code.get(x, y)) continue;
      let w = 1;
      while (x + w < code.size && code.get(x + w, y)) w++;
      cells.push([x + margin, y + margin, w, 1]);
      x += w;
    }
  }
  return { w: code.size + margin * 2, h: code.size + margin * 2, cells, labels: [] };
}

const escaped = (s: string) => s.replace(/[\\;,:"]/g, '\\$&');
export interface Wifi { name: string; password: string; security: 'WPA' | 'WEP' | 'nopass'; hidden: boolean }
/** The text phones read as a network to join. */
export function wifi({ name, password, security, hidden }: Wifi): string {
  return `WIFI:T:${security};S:${escaped(name)};${security === 'nopass' ? '' : `P:${escaped(password)};`}${hidden ? 'H:true;' : ''};`;
}

export interface Contact { name: string; phone: string; email: string; organization: string; link: string; address: string }
const card = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');
/** A contact card (vCard 3.0). */
export function contact(c: Contact): string {
  const name = c.name.trim(), at = name.lastIndexOf(' ');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${at < 0 ? card(name) : `${card(name.slice(at + 1))};${card(name.slice(0, at))}`}${at < 0 ? ';;;;' : ';;;'}`, `FN:${card(name)}`];
  if (c.organization) lines.push(`ORG:${card(c.organization)}`);
  if (c.phone) lines.push(`TEL:${card(c.phone)}`);
  if (c.email) lines.push(`EMAIL:${card(c.email)}`);
  if (c.link) lines.push(`URL:${c.link.replace(/\s/g, '')}`);
  if (c.address) lines.push(`ADR:;;${card(c.address)};;;;`);
  return `${lines.join('\r\n')}\r\nEND:VCARD\r\n`;
}

/** Bar and space widths of the 107 symbols of Code 128. */
const widths = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 '
  + '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 '
  + '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 '
  + '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 '
  + '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 '
  + '114131 311141 411131 211412 211214 211232 2331112').split(' ');

export function code128(text: string): Drawing {
  if (!text) throw new Error('Type something to put in the code.');
  if (!/^[\x20-\x7e]*$/.test(text)) throw new Error('Code 128 holds English letters, digits and punctuation only. Use a QR code for other text.');
  if (text.length > 80) throw new Error('This is too long for a barcode. Keep it to 80 characters, or use a QR code.');
  const digits = (at: number) => /^\d*/.exec(text.slice(at))![0].length;
  const values: number[] = [];
  let set: 'B' | 'C' | null = null, at = 0;
  while (at < text.length) {
    const run = digits(at);
    // Pairs of digits take one symbol. Switching costs one, so it pays for four or more.
    const pairs: boolean = run >= (set === 'C' ? 2 : 4) || (set === null && run === text.length && run % 2 === 0);
    if (pairs && !(run % 2 && set !== 'C')) {
      if (set !== 'C') values.push(set === null ? 105 : 99);
      set = 'C';
      values.push(Number(text.slice(at, at + 2)));
      at += 2;
    } else {
      if (set !== 'B') values.push(set === null ? 104 : 100);
      set = 'B';
      values.push(text.charCodeAt(at) - 32);
      at++;
    }
  }
  const check = values.reduce((sum, v, i) => sum + v * (i || 1), 0) % 103;
  const margin = 10, cells: Drawing['cells'] = [];
  let x = margin;
  const bars = [...values, check, 106].map((v) => widths[v]).join('');
  const length = [...bars].reduce((n, c) => n + Number(c), 0), h = Math.max(30, Math.min(80, Math.round(length * 0.4)));
  [...bars].forEach((c, i) => { if (i % 2 === 0) cells.push([x, 4, Number(c), h]); x += Number(c); });
  return { w: length + margin * 2, h: h + 8, cells, labels: [] };
}

/** All 13 digits, with the check digit added when only 12 are given. */
export function ean13Digits(text: string): string {
  const d = text.replace(/[\s-]/g, '');
  if (!/^\d{12,13}$/.test(d)) throw new Error('EAN-13 needs 12 or 13 digits.');
  const check = (10 - ([...d.slice(0, 12)].reduce((sum, c, i) => sum + Number(c) * (i % 2 ? 3 : 1), 0) % 10)) % 10;
  if (d.length === 13 && Number(d[12]) !== check) throw new Error(`The check digit is wrong. The last digit should be ${check}.`);
  return d.slice(0, 12) + check;
}
const left = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
export function ean13(text: string): Drawing {
  const d = ean13Digits(text), right = left.map((p) => [...p].map((b) => (b === '1' ? '0' : '1')).join(''));
  const bits = `101${[...d.slice(1, 7)].map((c, i) => (parity[Number(d[0])][i] === 'L' ? left[Number(c)] : [...right[Number(c)]].reverse().join(''))).join('')}01010${[...d.slice(7)].map((c) => right[Number(c)]).join('')}101`;
  const margin = 11, height = 62, top = 4, cells: Drawing['cells'] = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== '1') continue;
    const guard = i < 3 || (i >= 45 && i < 50) || i >= 92;
    let w = 1;
    while (bits[i + w] === '1') w++;
    cells.push([margin + i, top, w, guard ? height + 5 : height]);
    i += w - 1;
  }
  const y = top + height + 8, size = 9;
  const labels = [{ text: d[0], x: margin - 5, y, size }, ...[...d.slice(1)].map((c, i) => ({ text: c, x: margin + (i < 6 ? 3 + i * 7 + 3.5 : 50 + (i - 6) * 7 + 3.5), y, size }))];
  return { w: 95 + margin * 2, h: y + 3, cells, labels };
}

export interface Colors { width: number; dark: string; light: string }
/** Pixels for each module, a whole number so that every bar keeps its width. */
export const scaleFor = (d: Drawing, width: number) => Math.max(1, Math.floor(width / d.w));

export function toSvg(d: Drawing, { width, dark, light }: Colors): string {
  const path = d.cells.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('');
  const labels = d.labels.map((l) => `<text x="${l.x}" y="${l.y}" font-size="${l.size}" font-family="monospace" text-anchor="middle" fill="${dark}">${l.text}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round((width * d.h) / d.w * 100) / 100}" viewBox="0 0 ${d.w} ${d.h}"><rect width="${d.w}" height="${d.h}" fill="${light}"/><path fill="${dark}" shape-rendering="crispEdges" d="${path}"/>${labels}</svg>`;
}

/** How light a #rrggbb color looks, from 0 to 1. */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Why a reader might fail with these colors, or an empty string. */
export function colorWarning(dark: string, light: string): string {
  const fore = luminance(dark), back = luminance(light), contrast = (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05);
  if (contrast < 4) return 'These colors are too alike. Many scanners will not read the code. Use a darker color on a lighter one.';
  if (fore > back) return 'Many scanners cannot read light on dark. Swap the colors to be safe.';
  return '';
}
