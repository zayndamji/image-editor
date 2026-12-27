import type { Page } from '@playwright/test';
import { apply, expect, look, save, test, tool } from './helpers';
import { hear, openVideo, red, watch } from './video-helpers';

// phone.mov is 4 seconds long and red on the left. Blue covers the red during its first second.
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
  await fill(page, 'From', '0');
  await fill(page, 'Until', '1');
  await apply(page);
  await tool(page, 'Speed and direction');
}
const blue = ([r, , b]: number[]) => b > 180 && r < 80;
const at = async (page: Page, bytes: Buffer, ...times: number[]) => { const out = []; for (const t of times) { const [c] = (await watch(page, bytes, t, [0.2, 0.5])).at; out.push(blue(c) ? 'blue' : red(c) ? 'red' : 'other'); } return out; };

test('plays a video backwards, with its sound', async ({ editor: page }) => {
  await prepare(page);
  await page.getByLabel('Direction').selectOption('backwards');
  await apply(page);
  const { bytes } = await save(page);
  expect(Math.abs((await watch(page, bytes)).duration - 4)).toBeLessThan(0.1);
  expect(await at(page, bytes, 0.5, 2.7, 3.2, 3.8)).toEqual(['red', 'red', 'blue', 'blue']);
  const sound = await hear(page, bytes);
  expect(Math.abs(sound.seconds - 4)).toBeLessThan(0.1);
  expect(sound.level).toBeGreaterThan(0.05);
});

test('goes there and back, twice', async ({ editor: page }) => {
  await prepare(page);
  await page.getByLabel('Direction').selectOption('both');
  await fill(page, 'Times it plays value', '2');
  await expect(page.getByText('0:04.0 becomes 0:16.0')).toBeVisible();
  await apply(page);
  const { bytes } = await save(page);
  expect(Math.abs((await watch(page, bytes)).duration - 16)).toBeLessThan(0.2);
  expect(await at(page, bytes, 0.5, 4, 7.6, 8.5, 12, 15.6)).toEqual(['blue', 'red', 'blue', 'blue', 'red', 'blue']);
});

test('freezes a frame, at any speed', async ({ editor: page }) => {
  await prepare(page);
  const position = page.getByRole('slider', { name: 'Position' });
  await position.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await fill(page, 'Seconds', '3');
  await page.getByRole('button', { name: /^Freeze at/ }).click();
  await fill(page, 'Speed value', '200');
  await expect(page.getByText('0:04.0 becomes 0:05.0')).toBeVisible();
  await apply(page);
  const { bytes } = await save(page);
  expect(Math.abs((await watch(page, bytes)).duration - 5)).toBeLessThan(0.1);
  expect(await at(page, bytes, 0.3, 2.8, 4)).toEqual(['blue', 'blue', 'red']);
});

test('fades picture and sound in and out, also in a GIF', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Fade in and out');
  await fill(page, 'Fade in value', '1');
  await fill(page, 'Fade out value', '1');
  await apply(page);
  const { bytes } = await save(page), light = async (t: number) => (await watch(page, bytes, t, [0.2, 0.5])).at[0][0];
  expect(await light(0.05)).toBeLessThan(50);
  expect(await light(2)).toBeGreaterThan(180);
  expect(await light(3.93)).toBeLessThan(50);
  await tool(page, 'Compress and convert');
  await page.getByLabel('Format').selectOption('gif');
  await page.getByRole('button', { name: 'Make a GIF', exact: true }).click();
  await expect(page.locator('.document')).toContainText('GIF', { timeout: 20_000 });
  expect((await look(page, (await save(page)).bytes, [0.2, 0.5])).at[0][0]).toBeLessThan(50); // its first frame
});

test('the preview plays backwards too', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Speed and direction');
  await page.getByLabel('Direction').selectOption('backwards');
  const position = page.getByRole('slider', { name: 'Position' }), now = async () => Number(await position.getAttribute('aria-valuenow'));
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(now).toBeGreaterThan(2.5);
  await expect.poll(now).toBeLessThan(2.5);
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(await now()).toBeGreaterThan(0.2);
});
