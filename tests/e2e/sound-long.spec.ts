import { expect, open, save, test } from './helpers';
import { fixture, hear } from './video-helpers';

// long.flac lasts 70 minutes, which is too much to edit. It is silent except from 50:00 to 50:02.
test('cuts and converts a sound that is too long to edit', async ({ editor: page }) => {
  await open(page, await fixture('long.flac'));
  await expect(page.getByRole('heading', { name: 'long.flac is too long to edit' })).toBeVisible();
  const set = async (name: string, value: string) => { await page.getByLabel(name, { exact: true }).fill(value); await page.getByLabel(name, { exact: true }).press('Tab'); };
  await set('Start', '49:59');
  await set('End', '50:03');
  await page.getByLabel('Format').selectOption('mp3');
  const mp3 = await save(page);
  expect(mp3.name).toBe('long-cut.mp3');
  const heard = await hear(page, mp3.bytes);
  expect(Math.abs(heard.seconds - 4)).toBeLessThan(0.15);
  expect(heard.level).toBeGreaterThan(0.4); // the tone in the middle of the silence
  // Its own kind of file, without encoding again. FLAC pieces here are over a second long.
  await page.getByLabel('Only cut it, without losing quality').check();
  const same = await save(page);
  expect(same.name).toBe('long-cut.flac');
  expect((await hear(page, same.bytes)).seconds).toBeLessThan(5.6);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Open a sound to start' })).toBeVisible();
});

test('stops converting a long sound', async ({ editor: page }) => {
  await open(page, await fixture('long.flac'));
  await page.getByLabel('Format').selectOption('mp3');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^Stop/ }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await expect(page.locator('#options').getByRole('status')).toHaveCount(0);
});

test('leaves room for a too long sound on a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, await fixture('long.flac'));
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport({ ratio: 1 });
});
