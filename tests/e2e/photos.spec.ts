import { existsSync, readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import type { Page } from '@playwright/test';
import { photos } from '../photos/fetch.mjs';
import { applyToAll, convert, expect, save, smaller, test, tool } from './helpers';

// Real photos, all 20 open at once. Skipped until `npm run photos` has downloaded them.
const file = (name: string) => new URL(`../photos/${name}`, import.meta.url);
test.skip(!photos.every((p) => existsSync(file(p.name))), 'run "npm run photos" first');
test.setTimeout(90_000);
test.describe.configure({ mode: 'default' });

const originals = () => photos.map((p) => ({ ...p, bytes: readFileSync(file(p.name)) }));
async function openAll(page: Page) {
  await page.locator('input[type=file]').setInputFiles(photos.map((p) => file(p.name).pathname));
  await expect(page.locator('.file')).toHaveCount(20, { timeout: 30_000 });
}
async function finished(page: Page) {
  await expect(page.locator('.file').getByText('Working…')).toHaveCount(0, { timeout: 50_000 });
}
const saveAll = async (page: Page) => Object.values(unzipSync(new Uint8Array((await save(page, 'Save all 20 as a zip')).bytes)));
const sizes = (page: Page, files: Uint8Array[]) => Promise.all(files.map(async (f) => {
  const [w, h] = await page.evaluate(async (b) => {
    const m = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))]));
    return [m.width, m.height];
  }, Buffer.from(f).toString('base64'));
  return { w, h };
}));

for (const setup of ['AVIF', 'JPG']) test(`compresses 20 photos to ${setup}: none larger, sizes kept, hidden details gone`, async ({ editor: page }) => {
  const before = originals();
  expect(before.filter((p) => p.bytes.includes('Exif')).length).toBeGreaterThan(15); // so the check below means something
  await openAll(page);
  await convert(page, setup === 'AVIF' ? 'avif' : 'jpeg');
  await page.getByRole('button', { name: `Convert all 20 to ${setup}` }).click();
  await smaller(page);
  await page.getByRole('button', { name: 'Compress all 20' }).click();
  await finished(page);
  const after = await saveAll(page);
  expect(after).toHaveLength(20);
  after.forEach((f, i) => {
    expect(f.length, before[i].name).toBeLessThanOrEqual(before[i].bytes.length);
    expect(Buffer.from(f).includes('Exif'), before[i].name).toBe(false);
  });
  expect((await sizes(page, after)).map((s) => `${s.w}x${s.h}`)).toEqual(photos.map((p) => /\d+x\d+/.exec(p.name)![0]));
});

test('brings 20 photos under 100 KB', async ({ editor: page }) => {
  await openAll(page);
  await page.getByLabel('Under a file size').check();
  await page.getByLabel('Largest size in KB').fill('100');
  await page.getByLabel('Largest size in KB').blur();
  await page.getByLabel('Make the image smaller if quality would get poor').check();
  await page.getByRole('button', { name: 'Compress all 20' }).click();
  await finished(page);
  for (const f of await saveAll(page)) {
    expect(f.length).toBeLessThanOrEqual(100_000);
    expect(f.length).toBeGreaterThan(35_000);
  }
});

test('crops, resizes and recolours 20 photos together', async ({ editor: page }) => {
  await openAll(page);
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await applyToAll(page);
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('width');
  await page.getByLabel('Pixels').fill('600');
  await page.getByLabel('Pixels').press('Tab');
  await applyToAll(page);
  await tool(page, 'Filters');
  await page.getByRole('button', { name: 'Sepia' }).click();
  await applyToAll(page);
  expect(await sizes(page, await saveAll(page))).toEqual(photos.map(() => ({ w: 600, h: 600 })));
});
