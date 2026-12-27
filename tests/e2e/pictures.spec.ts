import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import type { Page } from '@playwright/test';
import { compress, expect, look, open, save, test, tool } from './helpers';
import { psdFile } from './psd-file';

const tiff = () => execFileSync('python3', ['-I', '-c', "import io,sys\nfrom PIL import Image\nb=io.BytesIO()\nImage.new('RGB',(400,300),(255,0,0)).save(b,'TIFF',save_all=True,compression='tiff_lzw',append_images=[Image.new('RGB',(200,500),(0,255,0)),Image.new('RGB',(100,100),(0,0,255))])\nsys.stdout.buffer.write(b.getvalue())"]);
const list = (page: Page) => page.locator('.options li');
const savePng = async (page: Page, name: string) => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]);
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
};

test('chooses pages of a TIFF', async ({ editor: page }) => {
  await open(page, { name: 'scan.tiff', buffer: tiff() });
  await expect(page.getByRole('alert')).toContainText('scan.tiff holds 3 pages');
  await tool(page, 'Pages and layers');
  await expect(list(page)).toHaveCount(3);
  const second = await savePng(page, 'Save Page 2 as PNG');
  expect(second.name).toBe('scan-page-2.png');
  const made = await look(page, second.bytes, [0.5, 0.5]);
  expect([made.w, made.h, made.at[0]]).toEqual([200, 500, [0, 255, 0, 255]]);
  await page.getByRole('checkbox', { name: /Page 2/ }).check();
  await page.getByRole('checkbox', { name: /Page 3/ }).check();
  const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save chosen as a zip' }).click()]);
  expect(Object.keys(unzipSync(readFileSync(await zip.path())))).toEqual(['scan-page-2.png', 'scan-page-3.png']);
  await page.screenshot({ path: 'test-results/shots/pages-light.png' });
  await page.getByRole('button', { name: 'Open chosen as images (2)' }).click();
  await expect(page.getByRole('button', { name: 'Close scan-page-3.png' })).toBeVisible();
  await expect.poll(() => page.workers().length).toBeLessThanOrEqual(2);
});

test('opens every picture of a HEIC that holds several', async ({ editor: page }) => {
  await open(page, { name: 'burst.heic', buffer: readFileSync('tests/fixtures/burst.heic') });
  await expect(page.getByRole('alert')).toContainText('holds 3 pictures');
  await tool(page, 'Pages and layers');
  await expect(list(page)).toHaveCount(3);
  const second = await savePng(page, 'Save Picture 2 as PNG');
  const made = await look(page, second.bytes, [0.5, 0.5]);
  expect([made.w, made.h]).toEqual([48, 64]);
  expect(made.at[0][1]).toBeGreaterThan(220);
  expect(made.at[0][0]).toBeLessThan(40);
});

test('opens a PSD flattened and saves single layers', async ({ editor: page }) => {
  const psd = psdFile(300, 200, [10, 120, 200], [
    { name: 'Background', left: 0, top: 0, w: 300, h: 200, rgba: [255, 0, 0, 255] },
    { name: 'Dot', left: 20, top: 30, w: 80, h: 40, rgba: [0, 255, 0, 128] },
    { name: 'Notes', left: 0, top: 0, w: 50, h: 50, rgba: [0, 0, 0, 255], hidden: true },
  ]);
  await open(page, { name: 'art.psd', buffer: psd });
  await expect(page.getByRole('button', { name: 'Close art.psd' })).toBeVisible();
  await compress(page, 'png');
  const flat = await look(page, (await save(page)).bytes, [0.5, 0.5]);
  expect([flat.w, flat.h, flat.at[0]]).toEqual([300, 200, [10, 120, 200, 255]]);
  await tool(page, 'Pages and layers');
  await expect(list(page)).toHaveCount(3);
  await expect(list(page).nth(2)).toContainText('hidden');
  const dot = await savePng(page, 'Save Dot as PNG');
  expect(dot.name).toBe('art-2-Dot.png');
  const made = await look(page, dot.bytes, [0.5, 0.5]);
  expect([made.w, made.h]).toEqual([80, 40]);
  expect(made.at[0][3]).toBe(128);
  expect(made.at[0][1]).toBeGreaterThan(250);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/shots/psd-phone.png' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'test-results/shots/psd-dark.png' });
});

test('says what is wrong with damaged files', async ({ editor: page }) => {
  await open(page, { name: 'cut.psd', buffer: psdFile(300, 200, [0, 0, 0], []).subarray(0, 900) });
  await expect(page.getByRole('alert')).toContainText('cut.psd: This PSD file is damaged');
  const loop = Buffer.from(tiff()), first = loop.readUInt32LE(4);
  loop.writeUInt32LE(first, first + 2 + loop.readUInt16LE(first) * 12);
  await open(page, { name: 'loop.tiff', buffer: loop });
  await expect(page.getByRole('alert')).toContainText('loop.tiff: This TIFF file is damaged');
});
