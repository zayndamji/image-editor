import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply, compress, expect, open, save, test, tool } from './helpers';

const folder = () => mkdtempSync(join(tmpdir(), 'meta-'));
/** A sideways JPEG with camera, date, author, place, comment and 72 DPI, made by Pillow. */
function photo(): Buffer {
  const path = join(folder(), 'p.jpg');
  execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image
from PIL.TiffImagePlugin import IFDRational as R
im = Image.new('RGB', (64, 48), (200, 30, 30))
ex = Image.Exif()
ex[0x10f] = 'Acme'; ex[0x110] = 'Snap 3'; ex[0x112] = 6; ex[0x13b] = 'Ada'; ex[0x8298] = 'Ada 2024'; ex[0x131] = 'SecretSoft'
ex[0x8769] = {0x9003: '2024:05:31 14:03:09', 0x829a: R(1, 250), 0x8827: 100}
ex[0x8825] = {1: 'N', 2: (R(37), R(25), R(30)), 3: 'W', 4: (R(122), R(5), R(0))}
im.save(sys.argv[1], exif=ex, dpi=(72, 72), comment=b'hidden words', quality=90)
`, path]);
  return readFileSync(path);
}
/** What Pillow finds in a saved file. */
function read(bytes: Buffer, name: string) {
  const path = join(folder(), name);
  writeFileSync(path, bytes);
  return JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1])
im.load()
ex = im.getexif()
sub, gps = ex.get_ifd(0x8769), ex.get_ifd(0x8825)
print(json.dumps({'size': im.size, 'make': ex.get(0x10f), 'artist': ex.get(0x13b), 'copyright': ex.get(0x8298), 'software': ex.get(0x131), 'turn': ex.get(0x112),
  'date': sub.get(0x9003), 'place': float(gps[2][0]) if 2 in gps else None, 'dpi': round(float(im.info['dpi'][0])) if 'dpi' in im.info else None}))
`, path]).toString());
}

test('shows what a photo holds, and removes it all unless asked', async ({ editor: page }) => {
  await open(page, { name: 'p.jpg', buffer: photo() });
  await tool(page, 'Metadata');
  const panel = page.locator('#options');
  for (const words of ['Acme Snap 3', '2024-05-31 14:03:09', 'Ada 2024', 'SecretSoft', '37.42500, -122.08333', '72 DPI', 'a comment']) await expect(panel).toContainText(words);
  await expect(page.getByLabel('Location')).not.toBeChecked();
  await tool(page, 'Compress and convert');
  await compress(page, 'jpeg');
  const out = read((await save(page)).bytes, 'o.jpg');
  expect([out.make, out.artist, out.date, out.place]).toEqual([null, null, null, null]);
});

test('keeps and edits what is chosen without touching the pixels, and undoes it', async ({ editor: page }) => {
  const original = photo();
  await open(page, { name: 'p.jpg', buffer: original });
  await tool(page, 'Metadata');
  await page.getByLabel('Camera, lens and settings').check();
  await page.getByLabel('Author', { exact: true }).fill('Grace Hopper');
  await page.getByLabel('Date and time taken').fill('2020-01-02T03:04:05');
  await page.getByLabel('DPI, for printing').fill('300');
  await page.getByLabel('DPI, for printing').press('Tab');
  await apply(page);
  const saved = await save(page), out = read(saved.bytes, 'o.jpg');
  expect(out).toMatchObject({ make: 'Acme', artist: 'Grace Hopper', date: '2020:01:02 03:04:05', copyright: null, software: null, place: null, dpi: 300, turn: 6 });
  expect(saved.bytes.includes('hidden words')).toBe(false);
  // The compressed picture data is the original's own.
  const scan = (b: Buffer) => b.subarray(b.indexOf(Buffer.from([0xff, 0xda])));
  expect(scan(saved.bytes).equals(scan(original))).toBe(true);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
});

test('writes the kept details into other formats, turned the right way, and says which can hold none', async ({ editor: page }) => {
  await open(page, { name: 'p.jpg', buffer: photo() });
  await tool(page, 'Metadata');
  await page.getByLabel('Author and copyright').check();
  await page.getByLabel('Location').check();
  await apply(page);
  await tool(page, 'Compress and convert');
  for (const format of ['png', 'webp', 'jpeg']) {
    await compress(page, format);
    const out = read((await save(page)).bytes, `o.${format}`);
    expect(out, format).toMatchObject({ artist: 'Ada', copyright: 'Ada 2024', make: null, date: null });
    expect(out.place, format).toBe(37);
    // Re-made pixels are already upright; the kept original still says it is sideways.
    expect(out.size[0] === 48 || out.turn === 6, `${format} ${out.size} ${out.turn}`).toBe(true);
  }
  await page.getByLabel('Format').selectOption('avif');
  await expect(page.getByText('AVIF can\'t hold metadata here')).toBeVisible();
});

test('opens a photo with damaged metadata', async ({ editor: page }) => {
  const bytes = photo(), at = bytes.indexOf('Exif');
  bytes.fill(0xff, at + 14, at + 60);
  await open(page, { name: 'bad.jpg', buffer: bytes });
  await tool(page, 'Metadata');
  await expect(page.getByText('Keep in the saved file')).toBeVisible();
});
