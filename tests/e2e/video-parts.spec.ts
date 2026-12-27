import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { apply, expect, save, test, tool } from './helpers';
import { hear, openVideo, red, watch } from './video-helpers';

// phone.mov is 4 seconds long, 240 x 320, and red on the left. Blue covers the red from 1 to 2 seconds.
const fill = async (page: Page, label: string, value: string) => { const box = page.getByLabel(label, { exact: true }); await box.fill(value); await box.blur(); };
async function prepare(page: Page) {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Hide an area');
  const r = (await page.locator('.image').boundingBox())!;
  await page.mouse.move(r.x + r.width * 0.05, r.y + r.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.7, { steps: 3 });
  await page.mouse.up();
  await page.getByLabel('Color', { exact: true }).fill('#0000ff');
  await page.getByLabel('Only part of the time').check();
  await fill(page, 'From', '1');
  await fill(page, 'Until', '2');
  await apply(page);
  await tool(page, 'Cut and split');
}
const splitAt = async (page: Page, time: string) => { await fill(page, 'Split at', time); await page.getByRole('button', { name: 'Split', exact: true }).click(); };
const blue = ([r, , b]: number[]) => b > 180 && r < 80;

test('cuts out the middle, in picture and sound', async ({ editor: page }) => {
  await prepare(page);
  await splitAt(page, '1');
  await splitAt(page, '2');
  await page.getByLabel('Keep part 2').uncheck();
  await expect(page.getByText('0:03.0 will be kept')).toBeVisible();
  await apply(page);
  const { bytes } = await save(page);
  for (const t of [0.5, 0.9, 1.1, 1.5, 2.5]) { const seen = await watch(page, bytes, t, [0.2, 0.5]); expect(red(seen.at[0])).toBe(true); expect(Math.abs(seen.duration - 3)).toBeLessThan(0.1); }
  expect(Math.abs((await hear(page, bytes)).seconds - 3)).toBeLessThan(0.1);
  await tool(page, 'Compress and convert');
  await page.getByLabel('Format').selectOption('gif');
  await expect(page.getByText(/^This is .* long/)).toHaveCount(0);
});

test('the preview skips what is cut out', async ({ editor: page }) => {
  await prepare(page);
  await splitAt(page, '0.5');
  await splitAt(page, '3');
  await page.getByLabel('Keep part 2').uncheck();
  const position = page.getByRole('slider', { name: 'Position' }), now = async () => Number(await position.getAttribute('aria-valuenow'));
  await position.focus();
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Play' }).click();
  const seen: number[] = [];
  await expect.poll(async () => { seen.push(await now()); return seen.at(-1); }, { intervals: [30] }).toBeGreaterThan(3);
  expect(seen.filter((t) => t > 0.75 && t < 2.95)).toEqual([]);
});

test('saves the parts as separate files', async ({ editor: page }) => {
  await prepare(page);
  await splitAt(page, '1');
  await splitAt(page, '2.5');
  await apply(page);
  const zip = await save(page, 'Save 3 parts as separate files'), files = unzipSync(new Uint8Array(zip.bytes));
  expect(zip.name).toBe('phone-parts.zip');
  expect(Object.keys(files)).toEqual(['phone-1.mp4', 'phone-2.mp4', 'phone-3.mp4']);
  const second = await watch(page, Buffer.from(files['phone-2.mp4']), 0.5, [0.2, 0.5]);
  expect(Math.abs(second.duration - 1.5)).toBeLessThan(0.1);
  expect(blue(second.at[0])).toBe(true);
});

test('splits into equal parts, and joins them again', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Cut and split');
  await fill(page, 'Equal parts', '4');
  await page.getByRole('button', { name: 'Split evenly' }).click();
  await expect(page.getByLabel(/^Keep part/)).toHaveCount(4);
  await page.getByRole('button', { name: 'Join part 2 to the one before' }).click();
  await expect(page.getByLabel(/^Keep part/)).toHaveCount(3);
});

// talk.webm is 6 seconds long. It is silent from 1.5 to 3.5 seconds, and shows something else from 3 seconds on.
test('leaves out the silent parts it finds', async ({ editor: page }) => {
  await openVideo(page, 'talk.webm');
  await tool(page, 'Cut and split');
  await page.getByText('Find the parts for me').click();
  await page.getByRole('button', { name: 'Leave out silent parts' }).click();
  await expect(page.getByLabel(/^Keep part/)).toHaveCount(3);
  await expect(page.getByLabel('Keep part 2')).not.toBeChecked();
  await expect(page.getByLabel('Part 2 starts at')).toHaveValue('0:01.6');
  await expect(page.getByLabel('Part 3 starts at')).toHaveValue('0:03.4');
  await apply(page);
  const heard = await hear(page, (await save(page)).bytes);
  expect(Math.abs(heard.seconds - 4.2)).toBeLessThan(0.15);
});

test('splits where a new scene begins, and says so when there is none', async ({ editor: page }) => {
  await openVideo(page, 'talk.webm');
  await tool(page, 'Cut and split');
  await page.getByText('Find the parts for me').click();
  await page.getByRole('button', { name: 'Split at new scenes' }).click();
  await expect(page.getByLabel(/^Keep part/)).toHaveCount(2);
  await expect(page.getByLabel('Part 2 starts at')).toHaveValue('0:03.0');
  await openVideo(page, 'green.webm');
  await page.getByRole('button', { name: /^green\.webm/ }).click();
  await page.getByText('Find the parts for me').click();
  await page.getByRole('button', { name: 'Split at new scenes' }).click();
  await expect(page.getByText('No new scenes were found.')).toBeVisible();
});
