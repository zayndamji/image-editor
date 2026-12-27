import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { expect, open, picture, test, tool } from './helpers';

test('lists a ZIP, and opens and saves single files from it', async ({ editor: page }) => {
  const jpg = await picture(page, 300, 200);
  const zip = Buffer.from(zipSync({ 'pictures/a.jpg': new Uint8Array(jpg), 'notes.txt': strToU8('hello from the zip'), '../../evil.txt': strToU8('x'), 'data.bin': new Uint8Array([0, 1, 2, 3]) }));
  await open(page, { name: 'bag.zip', buffer: zip });
  const window = page.getByRole('dialog', { name: 'Files in the ZIP' });
  await expect(window.getByRole('listitem')).toHaveCount(4);
  await expect(window).toContainText('4 files');
  await expect(window.getByRole('listitem').filter({ hasText: 'evil.txt' })).toContainText('cleaned up');
  const [d] = await Promise.all([page.waitForEvent('download'), window.getByRole('button', { name: 'Save notes.txt' }).click()]);
  expect(d.suggestedFilename()).toBe('notes.txt');
  const [e] = await Promise.all([page.waitForEvent('download'), window.getByRole('button', { name: 'Save evil.txt' }).click()]);
  expect(e.suggestedFilename()).toBe('evil.txt');
  const [f] = await Promise.all([page.waitForEvent('download'), window.getByRole('button', { name: 'Save pictures/a.jpg' }).click()]);
  expect(readFileSync(await f.path()).equals(jpg)).toBe(true);
  await window.getByRole('button', { name: 'Open pictures/a.jpg' }).click();
  await expect(window).toBeHidden();
  await expect(page.getByRole('button', { name: 'Close a.jpg' })).toBeVisible();
  await tool(page, 'ZIP files');
  await page.getByRole('button', { name: 'Show its files' }).click();
  await window.getByRole('button', { name: 'Open notes.txt' }).click();
  await expect(page.getByRole('tab', { name: /^Text/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveValue('hello from the zip');
});

test('says what is wrong with a damaged ZIP or file in it', async ({ editor: page }) => {
  const zip = Buffer.from(zipSync({ 'a.txt': strToU8('abc'.repeat(100)) }));
  await tool(page, 'ZIP files');
  await page.locator('.options input[type=file]').setInputFiles({ name: 'cut.zip', mimeType: '', buffer: zip.subarray(0, zip.length - 30) });
  await expect(page.getByRole('alert')).toContainText('damaged or cut off');
  const lying = Buffer.from(zip);
  lying.writeUInt32LE(10, lying.indexOf('PK\x01\x02') + 24);
  await page.locator('.options input[type=file]').setInputFiles({ name: 'bomb.zip', mimeType: '', buffer: lying });
  await page.getByRole('button', { name: 'Open a.txt' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('damaged');
});

test('fits a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const names = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`holiday pictures/a rather long file name number ${i}.jpg`, new Uint8Array(1000 * i)]));
  await open(page, { name: 'photos from the trip.zip', buffer: Buffer.from(zipSync(names)) });
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(14);
  expect(await page.locator('dialog[open]').evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/shots/zip-phone.png' });
  await page.getByRole('searchbox', { name: 'Find a file' }).fill('number 3');
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: 'test-results/shots/zip-light.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'test-results/shots/zip-dark.png' });
});
