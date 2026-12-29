import { detectFormat } from '../../src/lib/files';
import { compress, convertSmaller, expect, open, picture, save, test, tool } from './helpers';

test('says when the options no longer match the file made, and saves what they show', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 600, 400) });
  await compress(page, 'webp');
  const options = page.getByRole('complementary', { name: 'Options' }), again = options.getByRole('button', { name: 'See the result' });
  await expect(options.getByText('Compressed. Save keeps this file.')).toBeVisible();
  await expect(again).toHaveCount(0);
  await page.getByLabel('Quality value').fill('30');
  await page.getByLabel('Quality value').blur();
  await expect(again).toBeEnabled();
  await expect(page.getByText(/changed since this was made/)).toBeVisible();
  const out = await save(page);
  expect(detectFormat(out.bytes)).toBe('webp');
  await expect(page.getByText(/changed since this was made/)).toHaveCount(0);
});

test('does not call an enlarged image a number of percent larger', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 200, 150) });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('percent');
  await page.getByLabel('Percent value').fill('400');
  await page.getByLabel('Percent value').press('Tab');
  await tool(page, 'Compress');
  await compress(page, 'png');
  await expect(page.locator('.document').getByText('800 × 600')).toBeVisible();
  await expect(page.getByText(/% larger/)).toHaveCount(0);
});
