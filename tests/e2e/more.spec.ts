import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { detectFormat } from '../../src/lib/files';
import { apply, compress, done, expect, look, open, picture, save, test, tool } from './helpers';

const fixture = (name: string) => ({ name, buffer: readFileSync(new URL(`../fixtures/${name}`, import.meta.url)) });
const near = (a: number[], b: number[], by: number) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= by);
const frames = (page: import('@playwright/test').Page, bytes: Buffer) => page.evaluate(async (b) => {
  const d = new ImageDecoder({ data: new Uint8Array(b), type: 'image/gif' });
  await d.completed;
  await d.tracks.ready;
  const out = [];
  for (let i = 0; i < d.tracks.selectedTrack!.frameCount; i++) {
    const { image } = await d.decode({ frameIndex: i }), c = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext('2d')!;
    c.drawImage(image, 0, 0);
    out.push({ ms: image.duration! / 1000, w: image.displayWidth, h: image.displayHeight, at: [...c.getImageData(5, 5, 1, 1).data] });
  }
  return out;
}, [...bytes]);

test('opens HEIC and TIFF with the right colours', async ({ editor: page }) => {
  for (const name of ['p3.heic', 'lzw.tiff']) {
    await open(page, fixture(name));
    await page.getByRole('button', { name: `${name} ` }).first().click();
    await compress(page, 'png');
    const r = await look(page, (await save(page)).bytes, [0.25, 0.5], [0.75, 0.5]);
    expect([r.w, r.h]).toEqual([320, 240]);
    expect(near(r.at[0], [221, 0, 0], 8), `${name} ${r.at[0]}`).toBe(true);
    expect(near(r.at[1], [34, 170, 102], 8), `${name} ${r.at[1]}`).toBe(true);
  }
});

test('writes GIF, BMP and ICO', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png') });
  for (const [format, w, h] of [['gif', 300, 200], ['bmp', 300, 200], ['ico', 256, 256]] as const) {
    await compress(page, format);
    const out = await save(page);
    expect(out.name).toBe(`a.${format}`);
    expect(detectFormat(out.bytes)).toBe(format);
    const r = await look(page, out.bytes, [0.25, 0.5]);
    if (format !== 'ico') expect([r.w, r.h]).toEqual([w, h]);
    expect(near(r.at[0], [221, 0, 0], 12)).toBe(true);
  }
});

test('makes an image, opens Base64, and joins and splits', async ({ editor: page }) => {
  await tool(page, 'New image');
  await page.getByLabel('Width').fill('200'); await page.getByLabel('Width').press('Tab');
  await page.getByLabel('Height').fill('100'); await page.getByLabel('Height').press('Tab');
  await page.getByLabel('Color', { exact: true }).fill('#00ff00');
  await page.getByRole('button', { name: 'Create image' }).click();
  await done(page);
  const red = await picture(page, 100, 100, 'image/png');
  await page.getByLabel(/Base64 text/).fill(`data:image/png;base64,${red.toString('base64')}`);
  await page.getByRole('button', { name: 'Open Base64' }).click();
  await done(page);
  await tool(page, 'Join images');
  await page.getByRole('button', { name: 'Join 2 images' }).click();
  await expect(page.getByText(/Joined 2 images/)).toBeVisible();
  await tool(page, 'Compress and convert');
  await page.getByLabel('Format').selectOption('png');
  await page.getByLabel(/Keep every pixel/).check();
  await page.getByRole('button', { name: /^(Compress|Convert to [\w ]+)$/ }).click();
  await done(page);
  const r = await look(page, (await save(page)).bytes, [0.1, 0.5], [0.7, 0.5]);
  expect([r.w, r.h]).toEqual([300, 100]);
  expect(near(r.at[0], [0, 255, 0], 3)).toBe(true);
  expect(near(r.at[1], [221, 0, 0], 3)).toBe(true);
  await tool(page, 'Split into pieces');
  await page.getByLabel('Rows', { exact: true }).fill('1');
  const zip = unzipSync(new Uint8Array((await save(page, 'Save 3 pieces as a zip')).bytes));
  expect(Object.keys(zip)).toEqual([1, 2, 3].map((n) => `joined-row1-column${n}.png`));
  expect(await look(page, Buffer.from(zip['joined-row1-column3.png']), [0.25, 0.5])).toMatchObject({ w: 100, h: 100 });
});

test('makes an animation, then edits it without losing its frames', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 200, 100, 'image/png') }, { name: 'b.png', buffer: await picture(page, 200, 100, 'image/png', true) });
  await tool(page, 'Rotate and flip'); // so the two frames differ
  await page.getByRole('button', { name: 'Flip across' }).click();
  await apply(page);
  await tool(page, 'Join images');
  await page.getByLabel('Arrange as').selectOption('animation');
  await page.getByRole('button', { name: 'Join 2 images' }).click();
  await expect(page.getByText(/Joined 2 images/)).toBeVisible();
  await done(page);
  await tool(page, 'Animation');
  await page.getByLabel('Speed', { exact: true }).fill('200');
  await page.getByLabel('Play backwards').check();
  await apply(page);
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('percent');
  await apply(page);
  const f = await frames(page, (await save(page)).bytes);
  expect(f.map(({ ms, w, h }) => [ms, w, h])).toEqual([[250, 100, 50], [250, 100, 50]]);
  expect(near(f[0].at, [221, 0, 0], 12)).toBe(true); // backwards: b, whose left side is red, comes first
  expect(near(f[1].at, [221, 0, 0], 12)).toBe(false);
  await tool(page, 'Animation');
  const zip = unzipSync(new Uint8Array((await save(page, 'Save all 2 frames as a zip')).bytes));
  expect(Object.keys(zip)).toEqual(['frame-1.png', 'frame-2.png']);
});

test('puts a picture on every image and can undo it', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 300, 'image/png') }, { name: 'b.png', buffer: await picture(page, 200, 200, 'image/png') });
  await tool(page, 'Picture on top');
  const logo = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#fff"/></svg>');
  await page.getByLabel('Add a picture').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: logo });
  await apply(page, true);
  const zip = unzipSync(new Uint8Array((await save(page, 'Save all 2 as a zip')).bytes));
  for (const file of Object.values(zip)) expect((await look(page, Buffer.from(file), [0.45, 0.5])).at[0]).toEqual([255, 255, 255, 255]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
});

test('keeps the current image and the add button in view with many files open', async ({ editor: page }) => {
  const buffer = await picture(page, 60, 40, 'image/png');
  await open(page, ...Array.from({ length: 8 }, (_, i) => ({ name: `n${i}.png`, buffer })));
  await expect(page.getByRole('button', { name: 'Add images' })).toBeInViewport({ ratio: 1 });
  await tool(page, 'New image');
  await page.getByRole('button', { name: 'Create image' }).click();
  await done(page);
  await expect(page.getByRole('button', { name: /^new\.png/ })).toBeInViewport({ ratio: 1 });
});

test('says what to do when a format makes the file larger', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 900, 600) });
  await expect(page.getByText(/^This is larger than the original/)).toHaveCount(0);
  await compress(page, 'bmp');
  await expect(page.getByText(/^This is larger than the original/)).toBeVisible();
});

test('stops one photo or all of them, and asks for nothing they had not finished', async ({ editor: page }) => {
  const buffer = await picture(page, 4000, 3000);
  await open(page, ...[1, 2, 3, 4, 5, 6].map((n) => ({ name: `big${n}.jpg`, buffer })));
  await page.getByLabel('Format').selectOption('avif');
  await page.getByRole('button', { name: /^Convert all to AVIF|^Compress all/ }).click();
  await page.getByRole('button', { name: 'Stop all' }).click();
  await expect(page.getByText('Working…')).toHaveCount(0);
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
  await page.getByRole('button', { name: /^(Compress|Convert to [\w ]+)$/ }).click();
  await page.locator('.document').getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Working…')).toHaveCount(0);
  await expect(page.locator('.document')).toContainText('original');
  // It still works afterwards.
  await page.getByLabel('Format').selectOption('jpeg');
  await page.getByRole('button', { name: /^(Compress|Convert to [\w ]+)$/ }).click();
  await done(page);
  await expect(page.locator('.document')).toContainText(/smaller|larger/);
});

test('works on each photo separately: its edits, its format and its compression', async ({ editor: page }) => {
  await open(page, { name: 'one.png', buffer: await picture(page, 300, 200, 'image/png') }, { name: 'two.png', buffer: await picture(page, 300, 200, 'image/png') });
  const show = (name: string) => page.getByLabel('Open files').getByRole('button', { name: new RegExp(`^${name}`) }).click(), format = page.getByLabel('Format');
  await show('one');
  await compress(page, 'webp');
  await show('two');
  await expect(page.locator('.document')).toContainText('original PNG');
  await format.selectOption('jpeg');
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await apply(page);
  await expect(page.locator('.document')).toContainText('200 × 300 px, edited');
  await show('one');
  await expect(page.locator('.document')).toContainText('WebP, 300 × 200');
  await tool(page, 'Compress and convert');
  await expect(format).toHaveValue('webp');
  await show('two');
  await expect(format).toHaveValue('jpeg');
});
