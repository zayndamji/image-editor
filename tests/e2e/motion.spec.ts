import { expect, test } from './helpers';

const running = (page: import('@playwright/test').Page) => page.evaluate(() => document.getAnimations().length);

test('moves briefly, and not at all for people who asked for less', async ({ editor: page }) => {
  await page.evaluate(() => { const w = window as unknown as { moved: number[] }, run = Element.prototype.animate; w.moved = []; Element.prototype.animate = function (...a) { w.moved.push((a[1] as KeyframeAnimationOptions).duration as number); return run.apply(this, a); }; });
  const moved = () => page.evaluate(() => (window as unknown as { moved: number[] }).moved);
  await page.getByRole('tab', { name: 'Audio' }).click();
  await expect.poll(async () => (await moved()).length).toBeGreaterThan(0);
  for (const ms of await moved()) expect(ms).toBeLessThanOrEqual(200);
  await expect.poll(() => running(page)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const before = (await moved()).length;
  await page.getByRole('tab', { name: 'Video' }).click();
  await page.keyboard.press('/');
  expect(await running(page)).toBe(0);
  expect((await moved()).length).toBe(before);
});

test('the command bar is in the middle, and opens over the full width', async ({ editor: page }) => {
  const bar = (await page.getByRole('button', { name: 'Search or type a command' }).boundingBox())!, width = page.viewportSize()!.width;
  expect(Math.abs(bar.x + bar.width / 2 - width / 2)).toBeLessThanOrEqual(1);
  await page.keyboard.press('/');
  const box = page.getByRole('dialog', { name: 'Commands' });
  await expect.poll(async () => (await box.boundingBox())!.width).toBe(width);
  const list = (await page.getByRole('listbox').boundingBox())!;
  expect(list.y + list.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

for (const [reducedMotion, file] of [['no-preference', 'bouncing-ball.gif'], ['reduce', 'bouncing-ball-thumb.webp']] as const) test(`the example that moves shows ${file} with ${reducedMotion}`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion });
  await page.goto('/');
  await expect.poll(() => page.getByRole('button', { name: 'Bouncing ball' }).locator('img').evaluate((i: HTMLImageElement) => i.currentSrc)).toContain(file);
});
