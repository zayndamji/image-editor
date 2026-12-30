import { unzipSync } from 'fflate';
import { detectFormat } from '../../src/lib/files';
import { expect, look, save, test, tool } from './helpers';
import { openVideo, red } from './video-helpers';

// phone.mov is 240 x 320, 4 seconds long, and red on the left.
test('saves many frames in a zip, with the edits', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await tool(page, 'Save frames');
  await page.getByLabel('Image format').selectOption('jpeg');
  await page.getByLabel('Seconds between frames').fill('0.5');
  await page.getByLabel('Seconds between frames').blur();
  const zip = await save(page, 'Save 8 frames as a zip'), files = unzipSync(new Uint8Array(zip.bytes)), names = Object.keys(files);
  expect(zip.name).toBe('phone-frames.zip');
  expect(names).toHaveLength(8);
  expect(names[1]).toBe('phone-002-0m00.5s.jpg');
  expect(detectFormat(files[names[1]])).toBe('jpeg');
  const seen = await look(page, Buffer.from(files[names[1]]), [0.2, 0.5]);
  expect(seen).toMatchObject({ w: 240, h: 240 });
  expect(red(seen.at[0])).toBe(true);
  // The later ones are drawn after the worker that made them has ended.
  for (const name of names) expect(red((await look(page, Buffer.from(files[name]), [0.2, 0.5])).at[0]), name).toBe(true);
});

test('makes a contact sheet', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Save frames');
  await page.getByLabel('Pictures', { exact: true }).fill('6');
  await page.getByLabel('Pictures', { exact: true }).blur();
  await page.getByLabel('Columns', { exact: true }).fill('3');
  await page.getByLabel('Columns', { exact: true }).blur();
  const out = await save(page, 'Save contact sheet');
  expect(out.name).toBe('phone-sheet.png');
  const seen = await look(page, out.bytes, [0.05, 0.2], [0.05, 0.7]);
  expect(seen.w).toBe(1600);
  expect(seen.h).toBeGreaterThan(1200);
  expect(seen.at.every(red)).toBe(true);
});

test('saves one frame as JPG', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Save frames');
  await page.getByLabel('Image format').selectOption('jpeg');
  const out = await save(page, 'Save this frame');
  expect(out.name).toBe('phone-0m00.0s.jpg');
  expect(detectFormat(out.bytes)).toBe('jpeg');
});
