import { detectFormat } from '../../src/lib/files';
import { convert, done, expect, open, picture, save, smaller, test, tool } from './helpers';
import { openVideo } from './video-helpers';

const photo = async (page: import('@playwright/test').Page, name = 'photo.jpg') => ({ name, buffer: await picture(page, 600, 400) });

test('compresses and keeps the kind of file, converts and keeps the quality, or does both', async ({ editor: page }) => {
  await open(page, await photo(page));
  await expect(page.getByRole('button', { name: 'Saves as JPG' })).toBeVisible();
  await expect(page.getByLabel('Leave as it is')).toBeChecked();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await smaller(page);
  await expect(page.getByRole('group', { name: 'Open files' })).not.toContainText('edited');
  const small = await save(page);
  expect(detectFormat(small.bytes)).toBe('jpeg');
  await page.getByLabel('Leave as it is').check();
  await convert(page, 'webp');
  await expect(page.getByRole('button', { name: 'Saves as WebP' })).toBeVisible();
  const high = await save(page);
  expect(high.name).toBe('photo.webp');
  expect(detectFormat(high.bytes)).toBe('webp');
  await smaller(page);
  const both = await save(page);
  expect(detectFormat(both.bytes)).toBe('webp');
  expect(both.bytes.length).toBeLessThan(high.bytes.length * 0.9);
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); // only the last choice
  await expect(page.getByLabel('Leave as it is')).toBeChecked();
  await expect(page.getByRole('button', { name: 'Saves as WebP' })).toBeVisible();
});

test('an edit alone keeps the kind of file, and the format beside Save leads to Convert', async ({ editor: page }) => {
  await open(page, await photo(page));
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: /right/i }).first().click();
  expect(detectFormat((await save(page)).bytes)).toBe('jpeg');
  await page.getByRole('button', { name: 'Saves as JPG' }).click();
  await expect(page.getByLabel('Format')).toHaveValue('same');
});

test('compressing all files leaves each its kind, and converting all changes it', async ({ editor: page }) => {
  await open(page, await photo(page), { name: 'other.png', buffer: await picture(page, 300, 200, 'image/png') });
  await smaller(page);
  await page.getByRole('button', { name: 'Compress all 2' }).click();
  await done(page);
  await page.getByLabel('Open files').getByRole('button', { name: /^other/ }).click();
  await expect(page.getByRole('button', { name: 'Saves as PNG' })).toBeVisible();
  await convert(page, 'avif');
  await page.getByRole('button', { name: 'Convert all 2 to AVIF' }).click();
  await done(page);
  await page.getByLabel('Open files').getByRole('button', { name: /^photo/ }).click();
  await expect(page.locator('.document')).toContainText('now AVIF');
});

test('says what an edited video will be saved as', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await expect(page.getByRole('button', { name: 'Saves as MOV' })).toBeVisible();
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: /right/i }).first().click();
  await expect(page.getByRole('button', { name: 'Saves as MP4' })).toBeVisible();
  expect((await save(page)).name).toMatch(/\.mp4$/);
});

test('a sound is saved in the chosen format at once', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'Audio' }).click();
  await page.getByRole('button', { name: 'One small step' }).click();
  await expect(page.locator('.document')).toBeVisible();
  await tool(page, 'Convert');
  await expect(page.getByRole('button', { name: 'Saves as MP3' })).toBeVisible();
  await page.getByRole('button', { name: 'WAV', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saves as WAV' })).toBeVisible();
  expect((await save(page)).name).toMatch(/\.wav$/);
});

test('shows only the start until a file or a tool is chosen, and again once the last file is closed', async ({ editor: page }) => {
  const options = page.getByRole('complementary', { name: 'Options' }), nav = page.getByRole('navigation', { name: 'Tools' });
  for (const tab of ['Video', 'Audio', 'Text', 'PDF', 'ZIP', 'Photos']) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.locator('.start')).toBeVisible();
    await expect(options).toBeHidden();
    await expect(nav).toBeHidden();
  }
  await page.getByRole('button', { name: /^See all \d+ tools/ }).click();
  await open(page, await photo(page));
  await expect(options).toBeVisible();
  await expect(page.locator('.tools')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close photo.jpg' }).click();
  await expect(options).toBeHidden();
  await page.getByRole('button', { name: /^See all \d+ tools/ }).click();
  await nav.getByRole('button', { name: /^Curves/ }).click();
  await expect(options.getByRole('heading', { name: 'Curves' })).toBeVisible();
  await page.getByRole('tab', { name: 'Photos' }).click();
  await expect(options).toBeHidden();
});

test('a job on the start screen sets up what it says', async ({ editor: page }) => {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Turn HEIC into JPG' }).click()]);
  await picker.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: await picture(page, 300, 200, 'image/png') });
  await expect(page.getByRole('button', { name: 'Saves as JPG' })).toBeVisible();
  expect((await save(page)).name).toBe('a.jpg');
});

test('keeps the usual tools in sight, and explains the rest in one list', async ({ editor: page }) => {
  await open(page, await photo(page));
  const rail = page.locator('.rail'), list = page.locator('.tools');
  await expect(rail.getByRole('button')).toHaveCount(9);
  await rail.getByRole('button', { name: 'All tools' }).click();
  await expect(list).toContainText('Limits color, filters and blur to the part you select');
  await expect(list.getByRole('button', { name: /^Edit SVG/ })).toHaveCount(0);
  await expect(list.getByRole('button', { name: /^Pages and layers/ })).toHaveCount(0);
  await list.getByRole('button', { name: /^Curves/ }).click();
  await expect(rail.getByRole('button', { name: 'Curves' })).toHaveAttribute('aria-current', 'true');
  await rail.getByRole('button', { name: 'Crop' }).click();
  await expect(rail.getByRole('button', { name: 'Curves' })).toHaveCount(0);
});

test('on a phone, All tools is in reach without scrolling', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, await photo(page));
  await expect(page.locator('.rail').getByRole('button', { name: 'All tools' })).toBeInViewport({ ratio: 1 });
});
