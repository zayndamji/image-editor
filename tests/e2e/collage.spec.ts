import type { Page } from '@playwright/test';
import { expect, look, open, save, test, tool } from './helpers';

async function plain(page: Page, color: string, w = 600, h = 400) {
  return Buffer.from(await page.evaluate(async ({ color, w, h }) => {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d')!;
    x.fillStyle = color; x.fillRect(0, 0, w, h);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  }, { color, w, h }));
}
const three = async (page: Page) => open(page, { name: 'red.png', buffer: await plain(page, '#ff0000') }, { name: 'green.png', buffer: await plain(page, '#00ff00') }, { name: 'blue.png', buffer: await plain(page, '#0000ff') });
const ready = (page: Page) => expect(page.locator('[data-ready="true"]')).toBeVisible();
const rgb = (c: number[]) => c.slice(0, 3).map((v) => (v > 200 ? 1 : v < 60 ? 0 : v)).join('');

test('arranges pictures by a template and makes a new image', async ({ editor: page }) => {
  await three(page);
  await tool(page, 'Collage');
  await ready(page);
  await page.getByRole('button', { name: 'Side by side' }).click();
  await page.getByLabel('Shape').selectOption('3:2');
  await page.getByLabel('Longest side, px').fill('900');
  await page.getByLabel('Longest side, px').blur();
  await page.getByRole('button', { name: 'Make collage' }).click();
  await expect(page.getByRole('button', { name: 'Close collage.png' })).toBeVisible();
  const made = await look(page, (await save(page)).bytes, [0.17, 0.5], [0.5, 0.5], [0.83, 0.5], [0.002, 0.5]);
  expect([made.w, made.h]).toEqual([900, 600]);
  expect(made.at.map(rgb)).toEqual(['100', '010', '001', '111']);
});

test('still shows the pictures when they are drawn again later', async ({ editor: page }) => {
  await three(page);
  await tool(page, 'Collage');
  await ready(page);
  await page.getByRole('button', { name: 'Side by side' }).click();
  await page.waitForTimeout(700); // the workers that made the small copies are gone by now
  await page.getByRole('button', { name: 'Move red.png' }).press('ArrowRight');
  const seen = await page.locator('[data-ready] canvas').evaluate((c: HTMLCanvasElement) => {
    const x = new OffscreenCanvas(c.width, c.height).getContext('2d')!;
    x.drawImage(c, 0, 0);
    return [0.17, 0.5, 0.83].map((u) => [...x.getImageData(u * c.width, c.height / 2, 1, 1).data]);
  });
  expect(seen.map(rgb)).toEqual(['100', '010', '001']);
});

test('moves, resizes and turns a picture, and takes it back', async ({ editor: page }) => {
  await three(page);
  await tool(page, 'Collage');
  await ready(page);
  await page.getByRole('button', { name: 'Side by side' }).click();
  const red = page.getByRole('button', { name: 'Move red.png' }), frame = page.locator('[data-ready]');
  const f = (await frame.boundingBox())!, before = (await red.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + f.width / 3, before.y + before.height / 2, { steps: 5 });
  await page.mouse.up();
  const after = (await red.boundingBox())!;
  expect(after.x - before.x).toBeCloseTo(f.width / 3, -1);
  const corner = (await page.locator('.handle.size').boundingBox())!;
  await page.mouse.move(corner.x + 10, corner.y + 10);
  await page.mouse.down();
  await page.mouse.move(corner.x + 10, corner.y - f.height / 4, { steps: 5 });
  await page.mouse.up();
  expect((await red.boundingBox())!.height).toBeLessThan(after.height * 0.7);
  const dot = (await page.locator('.handle.turn').boundingBox())!, now = (await red.boundingBox())!;
  await page.mouse.move(dot.x + 10, dot.y + 10);
  await page.mouse.down();
  await page.mouse.move(now.x + now.width / 2 + 200, now.y + now.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('slider', { name: 'Angle' })).toHaveValue('90');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click(); await undo.click(); await undo.click();
  await expect.poll(async () => Math.round((await red.boundingBox())!.x)).toBe(Math.round(before.x));
  await expect(page.getByRole('slider', { name: 'Angle' })).toHaveValue('0');
});

test('keeps gaps, round corners and a transparent background, and leaves a picture out', async ({ editor: page }) => {
  await three(page);
  await tool(page, 'Collage');
  await page.getByRole('checkbox', { name: 'blue.png' }).uncheck();
  await page.getByRole('slider', { name: 'Round corners' }).fill('50');
  await page.getByLabel('Transparent background').check();
  await ready(page);
  await page.getByRole('button', { name: 'Make collage' }).click();
  await expect(page.getByRole('button', { name: 'Close collage.png' })).toBeVisible();
  const made = await look(page, (await save(page)).bytes, [0.5, 0.25], [0.5, 0.75], [0.002, 0.002]);
  expect(made.at[0][3]).toBe(255);
  expect(made.at[2][3]).toBe(0);
});

test('works by touch on a phone', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), page = await context.newPage();
  await page.goto('/');
  await three(page);
  await tool(page, 'Collage');
  await ready(page);
  await page.getByRole('button', { name: 'Scattered' }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Scattered' }).tap();
  const red = page.getByRole('button', { name: 'Move red.png' }), before = (await red.boundingBox())!;
  const cdp = await context.newCDPSession(page), x = before.x + before.width / 2, y = before.y + before.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * 12, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await red.boundingBox())!.x - before.x).toBeGreaterThan(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/shots/collage-phone.png' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: 'test-results/shots/collage-light.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'test-results/shots/collage-dark.png' });
  await context.close();
});
