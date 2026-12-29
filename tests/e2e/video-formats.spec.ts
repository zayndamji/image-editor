import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { detectFormat } from '../../src/lib/files';
import { convert, convertSmaller, expect, save, smaller, test, tool } from './helpers';
import { fixture, openVideo, red, watch } from './video-helpers';

const press = async (page: Page, name: string) => { await page.getByRole('button', { name, exact: true }).click(); await expect(page.locator('.document')).toContainText(/smaller|larger|size|kept/i, { timeout: 25_000 }); };

test('turns a MOV into an MP4 without making the picture again', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convert(page, 'mp4');
  await expect(page.getByText('the picture is copied as it is')).toBeVisible();
  await press(page, 'See the result');
  const { name, bytes } = await save(page), { buffer } = await fixture('phone.mov');
  expect(name).toBe('phone.mp4');
  expect(detectFormat(bytes)).toBe('mp4');
  expect(Math.abs(bytes.length / buffer.length - 1)).toBeLessThan(0.05);
  expect(bytes.includes('37.4275')).toBe(false); // the location is still left out
  expect(await watch(page, bytes)).toMatchObject({ w: 240, h: 320, sound: true });
});

test('says so when the picture has to be made again to convert it', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Filters');
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  await convert(page, 'mkv');
  await expect(page.getByText('The picture is made again in high quality')).toBeVisible();
});

test('makes MOV and MKV files, with fewer frames and less sound', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await smaller(page);
  await page.locator('summary', { hasText: 'More' }).click();
  await page.getByLabel('Frames per second').selectOption('10');
  await page.getByLabel(/^Sound/).selectOption('48000');
  for (const format of ['mov', 'mkv']) {
    await convertSmaller(page, format);
    await press(page, 'See the result');
    const out = await save(page);
    expect(detectFormat(out.bytes)).toBe(format);
    // Opened again here, since browsers don't play MKV on their own page.
    await page.locator('input[type=file]').first().setInputFiles({ name: `again.${format}`, mimeType: '', buffer: out.bytes });
    await page.getByRole('button', { name: new RegExp(`^again.${format}`) }).click();
    await tool(page, 'Details');
    await expect(page.locator('dl')).toContainText('H.264');
    await expect(page.locator('dt:text("Frames per second") + dd')).toHaveText(/^(9\.\d+|10(\.\d+)?)$/);
    await expect(page.locator('dt:text("Length") + dd')).toHaveText(/0:0(3\.9|4\.0)/);
    await page.getByRole('button', { name: `Close again.${format}` }).click();
    await tool(page, 'Compress');
  }
});

test('makes a GIF with fewer colors, no dots, and a number of loops', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convertSmaller(page, 'gif');
  await press(page, 'See the result');
  const large = (await save(page)).bytes;
  expect(large.includes('NETSCAPE2.0')).toBe(true);
  await page.locator('summary', { hasText: 'More' }).click();
  await page.getByLabel('Colors value').fill('16');
  await page.getByLabel('Colors value').blur();
  await page.getByLabel('Mix dots for smoother colors').uncheck();
  await page.getByLabel(/^Plays/).selectOption('3');
  await press(page, 'See the result');
  const small = (await save(page)).bytes, at = small.indexOf('NETSCAPE2.0') + 13;
  expect(small.length).toBeLessThan(large.length * 0.8);
  expect(small.readUInt16LE(at)).toBe(2); // two repeats after the first time
});

test('says which formats this browser has no encoder for, before anything is made', async ({ editor: page }) => {
  await page.evaluate(() => {
    const ask = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = async (c) => (c.codec.startsWith('avc') ? { supported: false, config: c } : ask(c));
  });
  await openVideo(page, 'phone.mov');
  await smaller(page);
  await tool(page, 'Convert');
  const format = page.getByLabel('Format');
  await expect(format.locator('option[value=mp4]')).toHaveText('MP4 (plays everywhere), not in this browser');
  await expect(format.locator('option[value=mp4]')).toBeDisabled();
  await expect(format.locator('option[value=webm]')).toBeEnabled();
  await expect(format.locator('option[value=gif]')).toBeEnabled();
  // Copying needs no encoder.
  await tool(page, 'Compress');
  await page.getByLabel('Leave as it is').check();
  await tool(page, 'Convert');
  await expect(format.locator('option[value=mp4]')).toBeEnabled();
});

test('makes an animated WebP from a video', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convertSmaller(page, 'webp');
  await press(page, 'See the result');
  const out = await save(page);
  expect(out.name).toBe('phone.webp');
  const path = join(mkdtempSync(join(tmpdir(), 'webp-')), 'v.webp');
  writeFileSync(path, out.bytes);
  const script = `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1])
ms = []
for i in range(im.n_frames):
    im.seek(i)
    im.load()
    ms.append(im.info['duration'])
im.seek(0)
print(json.dumps([im.format, im.size, len(ms), sum(ms), im.info.get('loop'), im.convert('RGB').getpixel((20, 160))]))
`;
  const [format, size, frames, ms, loop, left] = JSON.parse(execFileSync('python3', ['-I', '-c', script, path]).toString());
  expect([format, size, loop]).toEqual(['WEBP', [240, 320], 0]);
  expect(frames).toBeGreaterThan(40); // four seconds at 12 a second
  expect(Math.abs(ms - 4000)).toBeLessThan(150);
  expect(red(left), `${left}`).toBe(true);
});
