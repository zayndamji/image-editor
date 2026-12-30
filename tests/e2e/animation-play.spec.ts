import type { Page } from '@playwright/test';
import { expect, test, tool } from './helpers';

const canvas = (page: Page) => page.getByLabel('Preview of bouncing-ball.gif'), play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true }), rest = (page: Page) => page.getByRole('button', { name: 'Stand still' });
/** How many different pictures are seen in about a second. */
async function seen(page: Page) {
  const all = new Set<string>();
  for (let i = 0; i < 8; i++) { all.add((await canvas(page).screenshot()).toString('base64')); await page.waitForTimeout(90); }
  return all.size;
}
const ball = async (page: Page) => { await page.getByRole('button', { name: 'Bouncing ball' }).click(); await expect(page.locator('.document')).toBeVisible(); await expect(canvas(page)).toHaveAttribute('width', '480'); };

test('an opened GIF plays, also with edits, and stands still when asked or while drawing', async ({ editor: page }) => {
  await ball(page);
  await expect(rest(page)).toBeVisible();
  expect(await seen(page)).toBeGreaterThan(3);
  await tool(page, 'Filters');
  await page.getByRole('button', { name: 'Grayscale', exact: true }).click();
  await expect.poll(() => canvas(page).evaluate((c: HTMLCanvasElement) => { const o = new OffscreenCanvas(1, 1).getContext('2d')!; o.drawImage(c, 5, 5, 1, 1, 0, 0, 1, 1); const [r, g, b] = o.getImageData(0, 0, 1, 1).data; return Math.max(r, g, b) - Math.min(r, g, b); })).toBeLessThan(4);
  expect(await seen(page)).toBeGreaterThan(3);
  await tool(page, 'Draw');
  await expect(play(page)).toBeDisabled();
  await page.waitForTimeout(300);
  expect(await seen(page)).toBe(1);
  await tool(page, 'Rotate and flip');
  await rest(page).click();
  await page.waitForTimeout(300);
  expect(await seen(page)).toBe(1);
  await play(page).click();
  expect(await seen(page)).toBeGreaterThan(3);
});
test('does not play by itself for people who asked for less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await ball(page);
  expect(await seen(page)).toBe(1);
  await play(page).click();
  expect(await seen(page)).toBeGreaterThan(3);
});
test('playing one stops when it is closed', async ({ page }) => {
  await page.addInitScript(() => { const w = window as unknown as { open: number }, D = ImageDecoder; w.open = 0; window.ImageDecoder = class extends D { constructor(i: ImageDecoderInit) { super(i); w.open++; } close() { w.open--; super.close(); } }; });
  await page.goto('/');
  await ball(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { open: number }).open)).toBe(1);
  await page.getByRole('button', { name: 'Close bouncing-ball.gif' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { open: number }).open)).toBe(0);
});
test('shows the histogram while it plays', async ({ editor: page }) => {
  await ball(page);
  const without = await page.getByLabel(/histogram/i).count();
  await tool(page, 'Adjust color');
  await expect(rest(page)).toBeVisible();
  expect(without).toBe(0);
  await expect(page.getByLabel(/histogram/i)).toBeVisible();
});
