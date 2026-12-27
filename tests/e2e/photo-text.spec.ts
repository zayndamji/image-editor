import { existsSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { apply, expect, look, open, save, test, tool } from './helpers';

/** A black 400 by 400 picture. */
const black = async (page: Page) => Buffer.from(await page.evaluate(async () => {
  const c = new OffscreenCanvas(400, 400), x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, 400, 400);
  return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
}));
const slide = async (page: Page, name: string, value: number) => { const box = page.getByLabel(`${name} value`); await box.fill(String(value)); await box.blur(); };
/** The share of pixels that are clearly red, and the columns and rows they span. */
const red = (page: Page, bytes: Buffer) => page.evaluate(async (bytes) => {
  const b = await createImageBitmap(new Blob([new Uint8Array(bytes)])), x = new OffscreenCanvas(b.width, b.height).getContext('2d')!;
  x.drawImage(b, 0, 0);
  const d = x.getImageData(0, 0, b.width, b.height).data;
  let n = 0, left = b.width, right = 0, top = b.height, bottom = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90) {
    const px = (i / 4) % b.width, py = Math.floor(i / 4 / b.width);
    n++; left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py);
  }
  return { share: n / (b.width * b.height), w: right - left, h: bottom - top };
}, [...bytes]);

async function start(page: Page, words: string) {
  await open(page, { name: 'a.png', buffer: await black(page) });
  await tool(page, 'Text');
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByLabel('Text', { exact: true }).fill(words);
  await page.getByLabel('Color', { exact: true }).fill('#ff0000');
}
const saved = async (page: Page) => { await apply(page); return red(page, (await save(page)).bytes); };

test('spaces letters, bends text and draws a box behind it', async ({ editor: page }) => {
  await start(page, 'HELLO');
  const plain = await saved(page);
  await page.getByText('Box, shadow, spacing and curve').click();
  await slide(page, 'Letter spacing', 50);
  const spaced = await saved(page);
  expect(spaced.w).toBeGreaterThan(plain.w + 40);
  await slide(page, 'Letter spacing', 0);
  await slide(page, 'Curve', 60);
  const bent = await saved(page);
  expect(bent.h).toBeGreaterThan(plain.h * 1.5);
  await slide(page, 'Curve', 0);
  await page.getByLabel('Box behind the text').check();
  await page.getByLabel('Box color').fill('#0000ff');
  await apply(page);
  const at = (await look(page, (await save(page)).bytes, [0.5, 0.45])).at[0];
  expect(at[2]).toBeGreaterThan(100);
});

test('outline color, shadow and italic reach the file', async ({ editor: page }) => {
  await start(page, 'III');
  const plain = await saved(page);
  await page.getByLabel('Outline', { exact: true }).check();
  await page.getByLabel('Outline color').fill('#ff0000');
  const outlined = await saved(page);
  expect(outlined.share).toBeGreaterThan(plain.share * 1.3);
  await page.getByLabel('Italic').check();
  expect((await saved(page)).w).not.toBe(outlined.w);
});

test('uses a font file, in the saved picture too, and refuses other files', async ({ editor: page }) => {
  const font = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf';
  test.skip(!existsSync(font), 'needs a font file to try with');
  await start(page, 'iiiiii');
  const plain = await saved(page);
  const input = page.getByLabel('Use a font file of yours');
  await input.setInputFiles({ name: 'notes.ttf', mimeType: '', buffer: Buffer.from('not a font') });
  await expect(page.getByRole('alert')).toContainText('not a font');
  await input.setInputFiles({ name: 'mono.ttf', mimeType: '', buffer: readFileSync(font) });
  await expect(page.getByRole('combobox', { name: /^Font/ }).locator('option:checked')).toHaveText('mono.ttf');
  const own = await saved(page);
  expect(own.w).toBeGreaterThan(plain.w * 1.5); // every letter is as wide as the widest
  expect(await page.evaluate(() => Object.keys(localStorage).join())).not.toContain('font');
});
