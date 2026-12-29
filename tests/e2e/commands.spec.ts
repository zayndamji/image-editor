import type { Page } from '@playwright/test';
import { detectFormat } from '../../src/lib/files';
import { expect, look, open, picture, save, test } from './helpers';
import { openVideo, watch } from './video-helpers';

const field = (page: Page) => page.locator('dialog input[role=combobox]'); // lists to choose from are comboboxes too
async function type(page: Page, text: string) { await page.keyboard.press('ControlOrMeta+k'); await expect(field(page)).toBeFocused(); await page.keyboard.type(text); }
async function run(page: Page, text: string) { await type(page, text); await page.keyboard.press('Enter'); await expect(field(page)).toHaveCount(0); }
const photo = async (page: Page, name = 'photo.jpg') => ({ name, buffer: await picture(page, 600, 400) });

test('does what is typed to a photo, and takes it back', async ({ editor: page }) => {
  await open(page, await photo(page));
  await type(page, 'webp');
  await expect(page.getByRole('option').first()).toContainText('Convert to WebP');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Saves as WebP' })).toBeVisible();
  await run(page, 'crop square');
  await run(page, 'resize 200');
  await run(page, 'rotate left');
  const out = await save(page);
  expect(detectFormat(out.bytes)).toBe('webp');
  expect(await look(page, out.bytes)).toMatchObject({ w: 200, h: 200 });
  await run(page, 'brightness 40');
  await expect(page.getByLabel('Brightness value')).toHaveValue('40');
  await page.getByRole('button', { name: 'Undo that' }).click();
  await expect(page.getByLabel('Brightness value')).toHaveValue('0');
  await run(page, 'under 20 kb');
  expect((await save(page)).bytes.length).toBeLessThanOrEqual(20_000);
});

test('asks for a value that is missing, and goes back with Escape', async ({ editor: page }) => {
  await open(page, await photo(page));
  await type(page, 'set the width');
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveAttribute('placeholder', /1200/);
  await page.keyboard.type('hello');
  await expect(page.getByText('That doesn’t fit here.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveAttribute('placeholder', /^Try/);
  await page.keyboard.type('set the width');
  await page.keyboard.press('Enter');
  await page.keyboard.type('300');
  await expect(page.getByRole('option')).toHaveText(/Resize to 300 px wide/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.document')).toContainText('300 × 200 px, edited');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('option').first()).toContainText('Set the width'); // it is recent now
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
});

test('trims a video, and says why when it cannot', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await type(page, 'trim 0:09 to 0:12');
  await expect(page.getByRole('option').first()).toContainText('It is only 0:04.0 long');
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeVisible();
  await field(page).fill('trim 1 to 3');
  await page.keyboard.press('Enter');
  await run(page, '2x');
  await run(page, 'mute');
  expect((await watch(page, (await save(page)).bytes)).duration).toBeCloseTo(1, 0);
});

test('changes settings, goes to tabs and tools, and finds open files', async ({ editor: page }) => {
  await open(page, await photo(page, 'holiday.jpg'), await photo(page, 'garden.jpg'));
  await run(page, 'dark');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await run(page, 'garden');
  await expect(page.getByRole('group', { name: 'Open files' }).getByRole('button', { name: /^garden/ })).toHaveAttribute('aria-pressed', 'true');
  await run(page, 'ringtone');
  await expect(page.getByRole('tab', { name: 'Audio' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('complementary', { name: 'Options' }).getByRole('heading', { name: 'Ringtone' })).toBeVisible();
  await run(page, 'holiday');
  await expect(page.getByRole('tab', { name: 'Photos 2' })).toHaveAttribute('aria-selected', 'true');
  await run(page, 'shortcuts');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await run(page, 'close file');
  await expect(page.getByRole('tab', { name: 'Photos 1' })).toBeVisible();
});

test('edits texts, and opens files', async ({ editor: page }) => {
  await run(page, 'write a new text');
  await page.getByRole('textbox', { name: /text/i }).last().fill('pear\napple');
  await run(page, 'sort lines');
  await expect(page.locator('textarea').first()).toHaveValue('apple\npear');
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), run(page, 'open files')]);
  expect(picker.isMultiple()).toBe(true);
});

test('forgives a slip, explains when nothing fits, and works by pointer', async ({ editor: page }) => {
  await page.getByRole('button', { name: 'Search or type a command' }).click();
  await field(page).fill('compres');
  await expect(page.getByRole('option').first()).toContainText('Compress');
  await field(page).fill('qwertyuiop');
  await expect(page.getByText(/^Nothing fits/)).toBeVisible();
  await field(page).fill('curvse');
  await page.getByRole('option', { name: /^Curves/ }).click();
  await expect(page.getByRole('complementary', { name: 'Options' }).getByRole('heading', { name: 'Curves' })).toBeVisible();
  await page.keyboard.press('/');
  await expect(field(page)).toBeFocused();
});

test('keeps no file names or written words among the recent commands', async ({ editor: page }) => {
  await open(page, await photo(page, 'secret.jpg'));
  await run(page, 'add text Private words');
  await run(page, 'secret');
  await run(page, 'turn left');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/secret|Private/);
});
