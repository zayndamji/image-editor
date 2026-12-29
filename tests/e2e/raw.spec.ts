import type { Page } from '@playwright/test';
import { convertSmaller, done, expect, look, picture, save, test } from './helpers';

/** A RAW file as cameras lay it out: a TIFF that points to a JPEG, with the way the camera was held. */
function raw(jpeg: Buffer, orientation: number, mark = '') {
  const head = Buffer.alloc(16 + 2 + 3 * 12 + 4);
  head.write('II*\0'); head.writeUInt32LE(16, 4); head.write(mark, 8);
  head.writeUInt16LE(3, 16);
  [[274, orientation], [513, head.length], [514, jpeg.length]].forEach(([tag, value], i) => {
    const at = 18 + i * 12;
    head.writeUInt16LE(tag, at); head.writeUInt16LE(4, at + 2); head.writeUInt32LE(1, at + 4); head.writeUInt32LE(value, at + 8);
  });
  return Buffer.concat([head, jpeg]);
}
const open = async (page: Page, name: string, buffer: Buffer) => { await page.locator('input[type=file]').first().setInputFiles({ name, mimeType: '', buffer }); await done(page); };

test('opens the preview of a RAW file, turned as the camera was held, and saves a JPG', async ({ editor: page }) => {
  const jpg = await picture(page, 2000, 1500);
  for (const [name, mark] of [['held.nef', ''], ['held.cr2', 'CR']] as const) {
    await open(page, name, raw(jpg, 6, mark));
    await expect(page.getByRole('button', { name: `Close ${name}` })).toBeVisible();
  }
  await expect(page.getByText('This is the image the camera stored inside the RAW file.')).toBeVisible();
  await convertSmaller(page, 'jpeg');
  await page.getByRole('button', { name: 'See the result', exact: true }).click();
  await done(page);
  const saved = await save(page);
  expect(saved.name).toMatch(/held\.jpg/);
  // Turned a quarter: the red left half is now the top.
  const made = await look(page, saved.bytes, [0.5, 0.1], [0.9, 0.9]);
  expect([made.w, made.h]).toEqual([1500, 2000]);
  expect(made.at[0][0]).toBeGreaterThan(180);
  expect(made.at[0][2]).toBeLessThan(60);
  expect(made.at[1][0]).toBeLessThan(100);
});

test('says when a RAW file has no picture, or only a small one', async ({ editor: page }) => {
  await open(page, 'empty.dng', raw(Buffer.from('not a jpeg'), 1));
  await expect(page.getByRole('alert')).toContainText('holds no picture');
  await open(page, 'tiny.arw', raw(await picture(page, 640, 480), 1));
  await expect(page.getByRole('alert')).toContainText('only a small preview, 640 × 480 px');
});
