import type { Page } from '@playwright/test';
import { convertSmaller, expect, save, smaller, test, tool } from './helpers';
import { hear, openVideo, red, watch } from './video-helpers';

const choose = async (page: Page, format = 'smallest') => convertSmaller(page, format);
const compress = async (page: Page) => {
  await page.getByRole('button', { name: 'See the result', exact: true }).click();
  await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 100_000 });
};
test.setTimeout(150_000);

test('makes the smallest AV1 WebM, upright, whole and with sound, smaller than the browser\'s own AV1', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await smaller(page);
  await choose(page, 'av1');
  await compress(page);
  const own = (await save(page)).bytes;
  await choose(page);
  await tool(page, 'Convert');
  await expect(page.getByText(/Very slow:/)).toBeVisible();
  await tool(page, 'Compress');
  await compress(page);
  const out = await save(page), seen = await watch(page, out.bytes, 0.5, [0.2, 0.5]);
  expect(out.name).toBe('phone.webm');
  expect(out.bytes.includes('V_AV1')).toBe(true);
  expect(out.bytes.includes('A_OPUS')).toBe(true);
  expect(out.bytes.includes('37.4275')).toBe(false);
  expect(out.bytes.length).toBeLessThan(own.length);
  expect(seen).toMatchObject({ w: 240, h: 320 });
  expect(Math.abs(seen.duration - 4)).toBeLessThan(0.1);
  expect(red(seen.at[0])).toBe(true);
  expect(Math.abs((await hear(page, out.bytes)).seconds - 4)).toBeLessThan(0.2);
  // Every part of it plays, past where one piece ends and the next begins.
  expect(red((await watch(page, out.bytes, 3.5, [0.2, 0.5])).at[0])).toBe(true);
});

test('makes the smallest AV1 of an edited video, through speed and cuts', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Speed');
  await page.getByLabel('Speed value').fill('200');
  await page.getByLabel('Speed value').blur();
  await tool(page, 'Compress');
  await smaller(page);
  await choose(page);
  await compress(page);
  const out = await save(page), seen = await watch(page, out.bytes, 0.5, [0.2, 0.5]);
  expect(out.bytes.includes('V_AV1')).toBe(true);
  expect(seen).toMatchObject({ w: 240, h: 320 });
  expect(Math.abs(seen.duration - 2)).toBeLessThan(0.1);
  expect(red(seen.at[0])).toBe(true);
});

test('keeps the smallest AV1 under a chosen file size', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await smaller(page);
  await choose(page);
  await page.getByLabel('Under a file size').check();
  await page.getByLabel('Largest size in MB').fill('0.1');
  await page.getByLabel('Largest size in MB').blur();
  await compress(page);
  const { bytes } = await save(page);
  expect(bytes.includes('V_AV1')).toBe(true);
  expect(bytes.length).toBeLessThanOrEqual(100_000);
  expect(bytes.length).toBeGreaterThan(50_000);
});

test('stops the slow encoder at once', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await smaller(page);
  await choose(page);
  await page.getByRole('button', { name: 'See the result', exact: true }).click();
  await expect(page.locator('.document')).toContainText('Working…');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('Working…')).toHaveCount(0);
  await expect(page.locator('.document')).toContainText('original');
  await expect.poll(() => page.workers().length).toBeLessThan(2);
});
