import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { code128, colorWarning, contact, ean13, ean13Digits, qr, toSvg, wifi, type Drawing } from '../../src/lib/codes';

beforeAll(async () => {
  const bytes = readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm');
  await prepareZXingModule({ overrides: { wasmBinary: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer }, fireImmediately: true });
});

/** The drawing as pixels, read by a decoder that shares nothing with the code that made it. */
async function read(d: Drawing, k = 4) {
  const width = d.w * k, height = d.h * k, data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x, y, w, h] of d.cells) for (let j = y * k; j < (y + h) * k; j++) for (let i = x * k; i < (x + w) * k; i++) data.set([0, 0, 0], (j * width + i) * 4);
  const found = await readBarcodes({ data, width, height, colorSpace: 'srgb' } as ImageData, { tryHarder: true });
  return found.map((f) => ({ format: f.format, text: f.text }));
}

describe('QR codes', () => {
  it('holds text in any script, at every correction level', async () => {
    const text = 'Hello, world. Grüße, 日本語, 🙂';
    for (const level of ['L', 'M', 'Q', 'H'] as const) expect(await read(qr(text, level))).toEqual([{ format: 'QRCode', text }]);
  });
  it('makes a larger grid for stronger correction', () => {
    const text = 'a'.repeat(100);
    expect(qr(text, 'H').w).toBeGreaterThan(qr(text, 'L').w);
  });
  it('says when there is too much text', () => expect(() => qr('a'.repeat(5000), 'L')).toThrow(/too long/i));
});

describe('Wi-Fi and contact text', () => {
  it('escapes the marks that separate the fields', () => {
    expect(wifi({ name: 'a;b,c:d"e\\f', password: 'p;w', security: 'WPA', hidden: false })).toBe('WIFI:T:WPA;S:a\\;b\\,c\\:d\\"e\\\\f;P:p\\;w;;');
    expect(wifi({ name: 'open', password: 'ignored', security: 'nopass', hidden: true })).toBe('WIFI:T:nopass;S:open;H:true;;');
  });
  it('writes a vCard with only the fields given', () => {
    const card = contact({ name: 'Ada Lovelace', phone: '+44 1', email: 'a@example.org', organization: '', link: '', address: '1; Main, St' });
    expect(card).toBe('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lovelace;Ada;;;\r\nFN:Ada Lovelace\r\nTEL:+44 1\r\nEMAIL:a@example.org\r\nADR:;;1\\; Main\\, St;;;;\r\nEND:VCARD\r\n');
  });
});

describe('barcodes', () => {
  it('writes Code 128 that reads back, with every printable character and long numbers', async () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
    for (const text of [all.slice(0, 48), all.slice(48), 'AB1234567890', '12345678', '1', 'x12', '123456789x', 'ab\\{}']) expect(await read(code128(text), 3)).toEqual([{ format: 'Code128', text }]);
  });
  it('is shorter for digits', () => expect(code128('123456789012').w).toBeLessThan(code128('abcdefghijkl').w));
  it('refuses what Code 128 cannot hold here', () => {
    expect(() => code128('é')).toThrow(/Code 128/);
    expect(() => code128('')).toThrow();
    expect(() => code128('a'.repeat(81))).toThrow(/too long/i);
  });
  it('works out the EAN-13 check digit and rejects a wrong one', () => {
    expect(ean13Digits('400638133393')).toBe('4006381333931');
    expect(ean13Digits('4006381333931')).toBe('4006381333931');
    expect(() => ean13Digits('4006381333932')).toThrow(/check digit/i);
    expect(() => ean13Digits('12')).toThrow(/12 or 13/);
  });
  it('writes EAN-13 that reads back for every first digit', async () => {
    for (let first = 0; first < 10; first++) {
      const text = ean13Digits(`${first}12345678901`);
      const found = await read(ean13(text));
      // A first digit of 0 is the same code as UPC-A.
      expect(found[0].text.padStart(13, '0')).toBe(text);
    }
  });
});

describe('saving as SVG', () => {
  it('has the size and colors asked for and nothing but shapes and text', () => {
    const s = toSvg(ean13('4006381333931'), { width: 600, dark: '#102030', light: '#fefefe' });
    expect(s).toContain('width="600"');
    expect(s).toContain('fill="#102030"');
    expect(s).toContain('fill="#fefefe"');
    expect(s).not.toMatch(/script|href|http:\/\/(?!www\.w3\.org)/);
  });
});

describe('colors that would not scan', () => {
  it('warns for low contrast and for light on dark', () => {
    expect(colorWarning('#000000', '#ffffff')).toBe('');
    expect(colorWarning('#1a237e', '#fff8e1')).toBe('');
    expect(colorWarning('#999999', '#ffffff')).toMatch(/too alike/);
    expect(colorWarning('#ffff00', '#ffffff')).toMatch(/too alike/);
    expect(colorWarning('#ffffff', '#000000')).toMatch(/light on dark/i);
  });
});
