export type Coding = 'base64' | 'url' | 'html';

function toBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let raw = '';
  for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(raw);
}
function fromBase64(text: string) {
  let raw: string;
  try { raw = atob(text.replace(/\s/g, '').replaceAll('-', '+').replaceAll('_', '/')); } catch { throw new Error('This is not Base64.'); }
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Error('This Base64 holds a file that is not text, so it can’t be shown here.'); }
}

/** The names of the characters from 160 to 255, in order. */
const latin = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest '
  + 'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig '
  + 'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ');
const named: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', hellip: '…', bull: '•',
  euro: '€', trade: '™', larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', minus: '−', ne: '≠', le: '≤', ge: '≥', infin: '∞', prime: '′', Prime: '″', dagger: '†', permil: '‰',
  lsaquo: '‹', rsaquo: '›', OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009',
  ...Object.fromEntries(latin.map((name, i) => [name, String.fromCharCode(160 + i)])),
};
const escaped: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => escaped[c]);
/** Unknown names and numbers that are no character are left as written. */
const unescapeHtml = (text: string) => text.replace(/&(#[xX][0-9a-fA-F]+|#\d+|\w+);/g, (all, name: string) => {
  if (name[0] !== '#') return Object.hasOwn(named, name) ? named[name] : all;
  const code = /x/i.test(name[1]) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : all;
});

export function encode(text: string, as: Coding): string {
  if (as === 'base64') return toBase64(text);
  // Half of a character pair can't be written in a URL, so it becomes the replacement character.
  return as === 'url' ? encodeURIComponent(text.replace(/\p{Surrogate}/gu, '\ufffd')) : escapeHtml(text);
}
/** Throws with a plain message if the text is not in that form. */
export function decode(text: string, as: Coding): string {
  if (as === 'base64') return fromBase64(text);
  if (as === 'html') return unescapeHtml(text);
  try { return decodeURIComponent(text); } catch { throw new Error('A % here is not followed by a code that means a character.'); }
}

export async function hashes(bytes: Uint8Array<ArrayBuffer>): Promise<[string, string][]> {
  return Promise.all(['SHA-1', 'SHA-256', 'SHA-512'].map(async (name) => [name,
    Array.from(new Uint8Array(await crypto.subtle.digest(name, bytes)), (b) => b.toString(16).padStart(2, '0')).join('')] as [string, string]));
}

const latinText = ['Lorem ipsum dolor sit amet, consectetur adipiscing elit.', 'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.', 'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
  'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.', 'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
  'Curabitur pretium tincidunt lacus.', 'Nulla gravida orci a odio.', 'Praesent dapibus, neque id cursus faucibus, tortor neque egestas augue, eu vulputate magna eros eu erat.'];
/** Paragraphs of the usual made-up Latin, the same every time. */
export const placeholder = (paragraphs: number) =>
  Array.from({ length: paragraphs }, (_, p) => Array.from({ length: 5 }, (_, s) => latinText[(p * 5 + s) % latinText.length]).join(' ')).join('\n\n');
