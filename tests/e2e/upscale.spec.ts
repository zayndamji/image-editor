import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { applyToAll, compress, expect, look, open, picture, save, test, tool } from './helpers';

const fixture = (name: string) => readFile(new URL(`../fixtures/${name}`, import.meta.url));
const upscaled = (page: Page) => expect(page.getByText(/^Upscaling…/)).toHaveCount(0, { timeout: 25_000 });

/** The largest difference of any colour between two pictures of the same size. */
const difference = (page: Page, a: Buffer, b: Buffer) => page.evaluate(async (files) => {
  const [x, y] = await Promise.all(files.map(async (f) => {
    const m = await createImageBitmap(new Blob([new Uint8Array(f)])), c = new OffscreenCanvas(m.width, m.height).getContext('2d')!;
    c.drawImage(m, 0, 0);
    return c.getImageData(0, 0, m.width, m.height).data;
  }));
  return x.length === y.length ? x.reduce((most, v, i) => Math.max(most, Math.abs(v - y[i])), 0) : Infinity;
}, [[...a], [...b]]);

test("upscales exactly as the model author's version does", async ({ editor: page }) => {
  await open(page, { name: 'small.png', buffer: await fixture('upscale.png') });
  await tool(page, 'AI upscaler');
  await page.getByRole('button', { name: '4×' }).click();
  await expect(page.getByText('90 × 60 becomes 360 × 240 px')).toBeVisible();
  await page.getByRole('button', { name: 'Upscale', exact: true }).click();
  await upscaled(page);
  expect(await difference(page, (await save(page)).bytes, await fixture('upscale-expected.png'))).toBeLessThanOrEqual(4);
});

test('upscales a crop, then resizes and recolours it', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 1000, 600, 'image/png') });
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await page.getByLabel('Width').fill('200');
  await page.getByLabel('Width').press('Tab');
  await tool(page, 'AI upscaler');
  await page.getByRole('button', { name: '2×' }).click();
  await page.getByRole('button', { name: 'Upscale', exact: true }).click();
  await upscaled(page);
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 400, h: 400 });
  await tool(page, 'Rotate');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('width');
  await page.getByLabel('Pixels').fill('300');
  await page.getByLabel('Pixels').press('Tab');
  await tool(page, 'Compress');
  await compress(page, 'jpeg');
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 300, h: 300 });
  // Removing the tool gives back the ordinary size.
  await tool(page, 'AI upscaler');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await tool(page, 'Resize');
  await expect(page.getByText('200 × 200 becomes 300 × 300 px')).toBeVisible();
});

test('keeps clear areas clear', async ({ editor: page }) => {
  await open(page, { name: 'half.png', buffer: await picture(page, 80, 60, 'image/png', true) });
  await tool(page, 'AI upscaler');
  await page.getByRole('button', { name: '2×' }).click();
  await page.getByRole('button', { name: 'Upscale', exact: true }).click();
  await upscaled(page);
  const { w, h, at } = await look(page, (await save(page)).bytes, [0.2, 0.5], [0.8, 0.5], [0.48, 0.5]);
  expect([w, h]).toEqual([160, 120]);
  expect(at[0][3]).toBe(255);
  expect(at[1][3]).toBe(0);
  expect(at[2][0]).toBeGreaterThan(180); // no dark line along the edge
});

test('upscales every image in a zip', async ({ editor: page }) => {
  const buffer = await fixture('upscale.png');
  await open(page, { name: 'a.png', buffer }, { name: 'b.png', buffer });
  await tool(page, 'AI upscaler');
  await page.getByRole('button', { name: '2×' }).click();
  await applyToAll(page);
  await upscaled(page);
  const { unzipSync } = await import('fflate');
  const files = unzipSync((await save(page, 'Save all 2 as a zip')).bytes);
  expect(Object.keys(files)).toHaveLength(2);
  for (const f of Object.values(files)) expect(await look(page, Buffer.from(f))).toMatchObject({ w: 180, h: 120 });
});

test('stops when asked', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 2400, 1600) });
  await tool(page, 'AI upscaler');
  await page.getByRole('button', { name: '2×' }).click();
  await page.getByRole('button', { name: 'Upscale', exact: true }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await upscaled(page);
  await expect(page.getByText(/2400 × 1600 px/)).toBeVisible();
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
});

test('says so when the browser cannot upscale', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
  await page.goto('/');
  await open(page, { name: 'small.png', buffer: await fixture('upscale.png') });
  await tool(page, 'AI upscaler');
  await expect(page.getByText(/This browser can't run the AI upscaler/)).toBeVisible();
  await expect(page.getByRole('button', { name: '2×' })).toHaveCount(0);
});
