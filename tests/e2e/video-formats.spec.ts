import type { Page } from '@playwright/test';
import { detectFormat } from '../../src/lib/files';
import { apply, expect, save, test, tool } from './helpers';
import { fixture, openVideo, watch } from './video-helpers';

const press = async (page: Page, name: string) => { await page.getByRole('button', { name, exact: true }).click(); await expect(page.locator('footer')).toContainText(/smaller|larger|size|kept/i, { timeout: 25_000 }); };

test('turns a MOV into an MP4 without making the picture again', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await page.getByLabel('Format').selectOption('mp4');
  await page.getByLabel('No loss, only a new file type').check();
  await press(page, 'Convert');
  const { name, bytes } = await save(page), { buffer } = await fixture('phone.mov');
  expect(name).toBe('phone.mp4');
  expect(detectFormat(bytes)).toBe('mp4');
  expect(Math.abs(bytes.length / buffer.length - 1)).toBeLessThan(0.05);
  expect(bytes.includes('37.4275')).toBe(false); // the location is still left out
  expect(await watch(page, bytes)).toMatchObject({ w: 240, h: 320, sound: true });
});

test('says why it cannot copy when the picture was edited', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  await apply(page);
  await tool(page, 'Compress and convert');
  await page.getByLabel('No loss, only a new file type').check();
  await expect(page.getByText('so it has to be made again')).toBeVisible();
});

test('makes MOV and MKV files, with fewer frames and less sound', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await page.locator('summary', { hasText: 'More' }).click();
  await page.getByLabel('Frames per second').selectOption('10');
  await page.getByLabel(/^Sound/).selectOption('48000');
  for (const format of ['mov', 'mkv']) {
    await page.getByLabel('Format').selectOption(format);
    await press(page, 'Compress');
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
    await tool(page, 'Compress and convert');
  }
});

test('makes a GIF with fewer colors, no dots, and a number of loops', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await page.getByLabel('Format').selectOption('gif');
  await press(page, 'Make a GIF');
  const large = (await save(page)).bytes;
  expect(large.includes('NETSCAPE2.0')).toBe(true);
  await page.locator('summary', { hasText: 'More' }).click();
  await page.getByLabel('Colors value').fill('16');
  await page.getByLabel('Colors value').blur();
  await page.getByLabel('Mix dots for smoother colors').uncheck();
  await page.getByLabel(/^Plays/).selectOption('3');
  await press(page, 'Make a GIF');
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
  const format = page.getByLabel('Format');
  await expect(format.locator('option[value=mp4]')).toHaveText('MP4 (plays everywhere), not in this browser');
  await expect(format.locator('option[value=mp4]')).toBeDisabled();
  await expect(format.locator('option[value=webm]')).toBeEnabled();
  await expect(format.locator('option[value=gif]')).toBeEnabled();
  // Copying needs no encoder.
  await page.getByLabel(/No loss/).check();
  await expect(format.locator('option[value=mp4]')).toBeEnabled();
});
