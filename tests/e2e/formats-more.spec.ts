import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectFormat } from '../../src/lib/files';
import { apply, compress, done, expect, look, open, picture, save, test, tool } from './helpers';

const folder = () => mkdtempSync(join(tmpdir(), 'fmt-'));
const near = (a: number[], b: number[], by = 8) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= by);
/** Pillow reads TIFF, and FFmpeg's own libjxl reads JPEG XL, to a PNG that Pillow then reads. */
function read(bytes: Buffer, ext: 'tif' | 'jxl') {
  const dir = folder(), file = join(dir, `a.${ext}`), png = join(dir, 'a.png');
  writeFileSync(file, bytes);
  if (ext === 'jxl') execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-pix_fmt', 'rgba', png]);
  return JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1])
rgba = im.convert('RGBA')
w, h = im.size
ex = im.tag_v2 if im.format == 'TIFF' else {}
print(json.dumps({'format': im.format, 'mode': im.mode, 'size': [w, h], 'compression': im.info.get('compression'), 'left': rgba.getpixel((w // 4, h // 2)), 'right': rgba.getpixel((w * 3 // 4, h // 2)),
  'artist': ex.get(315), 'dpi': float(ex[282]) if 282 in ex else None}))
`, ext === 'jxl' ? png : file]).toString());
}

test('saves TIFF without loss, with transparency and chosen details, and opens it again', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png', true) });
  await tool(page, 'Metadata');
  await page.getByLabel('Author', { exact: true }).fill('Ada');
  await page.getByLabel('DPI, for printing').fill('300');
  await page.getByLabel('DPI, for printing').press('Tab');
  await apply(page);
  await tool(page, 'Compress and convert');
  await compress(page, 'tiff');
  await expect(page.getByText('This browser can’t show it')).toBeVisible();
  const out = await save(page);
  expect(out.name).toBe('a.tif');
  const r = read(out.bytes, 'tif');
  expect(r).toMatchObject({ format: 'TIFF', mode: 'RGBA', size: [300, 200], compression: 'tiff_adobe_deflate', artist: 'Ada', dpi: 300 });
  expect(r.left).toEqual([221, 0, 0, 255]);
  expect(r.right[3]).toBe(0);
  await open(page, { name: 'again.tif', buffer: out.bytes });
  await expect(page.locator('.file')).toHaveCount(2);
});

test('saves JPEG XL, lossy and exact, and opens it in a browser that cannot', async ({ editor: page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('jxl')) asked.push(r.url()); });
  await open(page, { name: 'a.png', buffer: await picture(page, 320, 240, 'image/png') });
  expect(asked).toEqual([]); // the codec loads only when needed
  await compress(page, 'jxl');
  const lossy = await save(page);
  expect(lossy.name).toBe('a.jxl');
  expect(detectFormat(lossy.bytes)).toBe('jxl');
  expect(near(read(lossy.bytes, 'jxl').left, [221, 0, 0])).toBe(true);
  await page.getByLabel('Keep every pixel exact').check();
  await compress(page);
  const exact = (await save(page)).bytes, r = read(exact, 'jxl');
  expect([r.size, r.left]).toEqual([[320, 240], [221, 0, 0, 255]]);
  expect(exact.length).toBeGreaterThan(lossy.bytes.length);

  await page.getByRole('button', { name: 'Close a.png' }).click();
  // Newer Chrome can read JPEG XL itself. Take that away, as in the browsers that can't.
  await page.evaluate(() => {
    const own = window.createImageBitmap.bind(window);
    window.createImageBitmap = (async (from: ImageBitmapSource, ...rest: []) => {
      if (from instanceof Blob && new Uint8Array(await from.slice(0, 2).arrayBuffer()).join() === '255,10') throw new DOMException('no', 'InvalidStateError');
      return own(from, ...rest);
    }) as typeof createImageBitmap;
  });
  await open(page, { name: 'in.jxl', buffer: exact });
  await expect.poll(() => asked.some((url) => url.includes('jxl_dec'))).toBe(true);
  await compress(page, 'png');
  const png = await look(page, (await save(page)).bytes, [0.25, 0.5]);
  expect([png.w, png.h, png.at[0]]).toEqual([320, 240, [221, 0, 0, 255]]);
});

test('keeps a JPEG XL under a size limit', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 600, 400) });
  await page.getByLabel('Format').selectOption('jxl');
  await page.getByLabel('A file size').check();
  await page.getByLabel('Largest size in KB').fill('20');
  await page.getByLabel('Largest size in KB').press('Tab');
  await compress(page);
  expect((await save(page)).bytes.length).toBeLessThanOrEqual(20_000);
});

test('cut-off JPEG XL and TIFF files give a plain error', async ({ editor: page }) => {
  const tiff = readFileSync(new URL('../fixtures/lzw.tiff', import.meta.url));
  await page.locator('input[type=file]').setInputFiles([
    { name: 'cut.jxl', mimeType: '', buffer: Buffer.from([0xff, 0x0a, 1, 2, 3, 4, 5]) },
    { name: 'cut.tif', mimeType: '', buffer: tiff.subarray(0, 40) },
  ]);
  await done(page);
  await expect(page.getByRole('alert')).toContainText('cut.jxl', { timeout: 20_000 });
  await expect(page.getByRole('alert')).toContainText('cut.tif');
  await expect(page.locator('.file')).toHaveCount(0);
});
