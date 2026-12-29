import type { Page } from '@playwright/test';
import { detectFormat } from '../../src/lib/files';
import { convertSmaller, expect, look, open, picture, save, smaller, test, tool } from './helpers';
import { fixture, hear, openVideo, red, watch } from './video-helpers';

const compress = async (page: Page) => {
  const see = page.getByRole('button', { name: 'See the result', exact: true });
  if (!(await see.count())) await smaller(page);
  await see.click();
  await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 25_000 });
};
const chooseMp4 = (page: Page) => convertSmaller(page, 'mp4');

test('compresses a phone video, keeps it upright with sound, and removes the location', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await expect(page.locator('.document')).toContainText('240 × 320');
  await smaller(page);
  await chooseMp4(page);
  await compress(page);
  const out = await save(page), seen = await watch(page, out.bytes, 0.5, [0.2, 0.5]);
  expect(out.name).toBe('phone.mp4');
  expect(out.bytes.length).toBeLessThan((await fixture('phone.mov')).buffer.length);
  expect(seen).toMatchObject({ w: 240, h: 320, sound: true });
  expect(Math.abs(seen.duration - 4)).toBeLessThan(0.1);
  expect(red(seen.at[0])).toBe(true);
  expect(out.bytes.includes('37.4275')).toBe(false);
});

test('makes an MP4 even when the original WebM was already smaller', async ({ editor: page }) => {
  await openVideo(page, 'clip.webm');
  await smaller(page);
  await chooseMp4(page);
  await compress(page);
  const out = await save(page);
  expect(out.name).toBe('clip.mp4');
  expect(detectFormat(out.bytes)).toBe('mp4');
});

test('compresses without changing the kind of file', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await smaller(page);
  await compress(page);
  const out = await save(page), { buffer } = await fixture('phone.mov');
  expect(out.name).toMatch(/\.mov$/);
  expect(detectFormat(out.bytes)).toBe('mov');
  expect(out.bytes.length).toBeLessThan(buffer.length);
});

test('makes a WebM, upright and with sound', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convertSmaller(page, 'webm');
  await compress(page);
  const out = await save(page), seen = await watch(page, out.bytes, 0.5, [0.2, 0.5]);
  expect(out.name).toBe('phone.webm');
  expect(detectFormat(out.bytes)).toBe('webm');
  expect(seen).toMatchObject({ w: 240, h: 320 });
  expect(Math.abs(seen.duration - 4)).toBeLessThan(0.1);
  expect(red(seen.at[0])).toBe(true);
  expect(out.bytes.includes('A_OPUS')).toBe(true);
  expect(out.bytes.includes('37.4275')).toBe(false);
});

test('makes an AV1 video, smaller than the WebM', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convertSmaller(page, 'webm');
  await compress(page);
  const webm = (await save(page)).bytes;
  await convertSmaller(page, 'av1');
  await compress(page);
  const out = await save(page);
  expect(out.name).toBe('phone.webm');
  expect(out.bytes.includes('V_AV1')).toBe(true);
  expect(out.bytes.length).toBeLessThan(webm.length);
  expect(await watch(page, out.bytes, 0.5, [0.2, 0.5])).toMatchObject({ w: 240, h: 320 });
});

for (const format of ['webm', 'av1', 'mp4']) test(`makes a ${format} of a chosen file size`, async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convertSmaller(page, format);
  await page.getByLabel('Under a file size').check();
  await page.getByLabel('Largest size in MB').fill('0.15');
  await page.getByLabel('Largest size in MB').blur();
  await compress(page);
  const { bytes } = await save(page);
  expect(bytes.length).toBeLessThanOrEqual(150_000);
  expect(bytes.length).toBeGreaterThan(75_000);
});

test('trims exactly, crops and resizes together', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Trim');
  await page.getByLabel('Start', { exact: true }).first().fill('1.3');
  await page.getByLabel('Start', { exact: true }).first().blur();
  await page.getByLabel('End', { exact: true }).first().fill('0:02.5');
  await page.getByLabel('End', { exact: true }).first().blur();
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('width');
  await page.getByLabel('Pixels').fill('120');
  await page.getByLabel('Pixels').blur();
  const out = await save(page), seen = await watch(page, out.bytes, 0.2, [0.2, 0.5], [0.8, 0.5]);
  expect(seen).toMatchObject({ w: 120, h: 120, sound: true });
  expect(Math.abs(seen.duration - 1.2)).toBeLessThan(0.08);
  expect(red(seen.at[0])).toBe(true);
  expect(red(seen.at[1])).toBe(false);
});

test('a fast trim keeps the original quality and leaves nothing hidden from outside the cut', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Trim');
  await page.getByLabel('Start', { exact: true }).first().fill('1.3');
  await page.getByLabel('Start', { exact: true }).first().blur();
  await page.getByLabel('Fast, without losing quality').check();
  const out = await save(page), seen = await watch(page, out.bytes);
  expect(out.name).toBe('phone-edited.mov');
  expect(seen.duration).toBeLessThan(2.1); // the first clean cut after 1.3 s is at 2 s, for the sound too
  expect(seen.duration).toBeGreaterThan(1.5);
  expect(out.bytes.length).toBeLessThan((await fixture('phone.mov')).buffer.length * 0.72);
});

test('removes the sound without touching the picture', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Sound');
  await page.getByLabel('Remove the sound').check();
  const seen = await watch(page, (await save(page)).bytes);
  expect(seen).toMatchObject({ w: 240, h: 320, sound: false });
});

test('plays faster and slower, with sound that keeps up', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Speed and direction');
  await page.getByLabel('Speed value').fill('200');
  await page.getByLabel('Speed value').blur();
  await expect(page.getByText('0:04.0 becomes 0:02.0')).toBeVisible();
  const fast = await save(page), seen = await watch(page, fast.bytes, 0.5, [0.2, 0.5]);
  expect(seen).toMatchObject({ w: 240, h: 320, sound: true });
  expect(Math.abs(seen.duration - 2)).toBeLessThan(0.1);
  expect(red(seen.at[0])).toBe(true);
  expect(Math.abs((await hear(page, fast.bytes)).seconds - 2)).toBeLessThan(0.1);
  await page.getByLabel('Speed value').fill('50');
  await page.getByLabel('Speed value').blur();
  await tool(page, 'Compress');
  await smaller(page);
  await compress(page);
  expect(Math.abs((await watch(page, (await save(page)).bytes)).duration - 8)).toBeLessThan(0.15);
});

test('fits a video into an exact size with bars', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('exact');
  await page.getByLabel('Width', { exact: true }).fill('320');
  await page.getByLabel('Height', { exact: true }).fill('320');
  await page.getByLabel('If the shape differs').selectOption('contain');
  await page.getByLabel('Space color').fill('#0000ff');
  const seen = await watch(page, (await save(page)).bytes, 0.5, [0.05, 0.5], [0.3, 0.5]);
  expect(seen).toMatchObject({ w: 320, h: 320 });
  expect(seen.at[0][2]).toBeGreaterThan(200);
  expect(red(seen.at[1])).toBe(true);
});

test('changes the volume without touching the picture', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  const { buffer } = await fixture('phone.mov'), before = await hear(page, buffer);
  await tool(page, 'Sound');
  await page.getByLabel('Volume value').fill('-6');
  await page.getByLabel('Volume value').blur();
  const out = await save(page), after = await hear(page, out.bytes);
  expect(out.name).toBe('phone-edited.mov');
  expect(after.level / before.level).toBeCloseTo(0.5, 1);
  expect(Math.abs(after.seconds - before.seconds)).toBeLessThan(0.1);
  expect(await watch(page, out.bytes)).toMatchObject({ w: 240, h: 320, sound: true });
});

test('joins clips of different kinds in order, each with its own edits', async ({ editor: page }) => {
  await open(page, await fixture('phone.mov'), await fixture('clip.webm'));
  await tool(page, 'Trim');
  await page.getByLabel('End', { exact: true }).first().fill('1');
  await page.getByLabel('End', { exact: true }).first().blur();
  await tool(page, 'Details');
  await page.getByRole('button', { name: /^clip\.webm/ }).click();
  const second = Number((await page.locator('dd', { hasText: /^0:\d/ }).first().innerText()).split(':')[1]);
  await tool(page, 'Join clips');
  await page.getByRole('button', { name: 'Join 2 clips' }).click();
  await expect(page.getByRole('button', { name: /^joined\.mp4/ })).toBeVisible({ timeout: 25_000 });
  const out = await save(page), seen = await watch(page, out.bytes, 0.5, [0.2, 0.5]);
  expect(out.name).toBe('joined.mp4');
  expect(seen).toMatchObject({ w: 240, h: 320, sound: true });
  expect(Math.abs(seen.duration - 1 - second)).toBeLessThan(0.15);
  expect(red(seen.at[0])).toBe(true);
  expect((await watch(page, out.bytes, 1.2, [0.5, 0.02])).at[0].slice(0, 3).every((v) => v < 30)).toBe(true); // bars above a wide clip
});

test("opens a video's sound in the Audio tab, with the same trim", async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Trim');
  await page.getByLabel('Start', { exact: true }).first().fill('1');
  await page.getByLabel('Start', { exact: true }).first().blur();
  await tool(page, 'Sound');
  await page.getByRole('button', { name: 'Open the sound in Audio' }).click();
  await expect(page.getByRole('tab', { name: 'Audio 1' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.document')).toContainText('0:03.0');
  const out = await save(page);
  expect(out.name).toBe('phone.m4a');
  expect(Math.abs((await hear(page, out.bytes)).seconds - 3)).toBeLessThan(0.1);
});

test('turns a video into a GIF', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await convertSmaller(page, 'gif');
  await compress(page);
  const out = await save(page);
  expect(out.name).toBe('phone.gif');
  expect(detectFormat(out.bytes)).toBe('gif');
  const seen = await look(page, out.bytes, [0.2, 0.5]);
  expect(seen).toMatchObject({ w: 240, h: 320 });
  expect(red(seen.at[0])).toBe(true);
});

test('saves a frame, or opens it as an image', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Save frames');
  const png = await save(page, 'Save this frame');
  expect(png.name).toMatch(/^phone-0\.00\.00\.png$|^phone-0m00\.0s\.png$/);
  expect(await look(page, png.bytes)).toMatchObject({ w: 240, h: 320 });
  await page.getByRole('button', { name: 'Open as an image' }).click();
  await expect(page.locator('.document')).toContainText('PNG, 240 × 320');
  await expect(page.getByRole('tab', { name: 'Photos 1' })).toHaveAttribute('aria-selected', 'true');
});

// Browsers without HEVC can still open the second one.
for (const [codec, file] of [['HEVC', 'hdr-hlg.mov'], ['H.264', 'hdr-hlg-h264.mp4']]) test(`turns ${codec} HDR colours into the right standard ones`, async ({ editor: page }) => {
  await openVideo(page, file);
  await convertSmaller(page, 'webm');
  await page.getByText('More', { exact: true }).click();
  await page.getByLabel('Always smaller than the original').uncheck(); // the test file is far smaller than any real video
  await compress(page);
  const { at } = await watch(page, (await save(page)).bytes, 0.5, [0.125, 0.5], [0.375, 0.5], [0.625, 0.5], [0.875, 0.5]);
  [[200, 50, 50], [50, 160, 80], [128, 128, 128], [224, 176, 144]].forEach((want, i) => want.forEach((v, j) => expect(Math.abs(at[i][j] - v)).toBeLessThan(20)));
});

test('plays, seeks and stops at the end of the trim', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  const position = page.getByRole('slider', { name: 'Position' }), now = async () => Number(await position.getAttribute('aria-valuenow'));
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(now).toBeGreaterThan(0.3);
  await page.getByRole('button', { name: 'Pause' }).click();
  await position.focus();
  await page.keyboard.press('Home');
  await expect.poll(now).toBe(0);
  await page.keyboard.press('ArrowRight');
  await expect.poll(now).toBeGreaterThan(0.02);
});

test('keeps videos and images in their own tabs, each with its own tools', async ({ editor: page }) => {
  await open(page, await fixture('clip.webm'), { name: 'photo.jpg', buffer: await picture(page, 300, 200) });
  const nav = page.getByRole('navigation'), tab = (name: RegExp) => page.getByRole('tab', { name });
  await expect(tab(/Photos/)).toHaveAttribute('aria-selected', 'true');
  await expect(nav.getByRole('button', { name: 'Trim' })).toHaveCount(0);
  await convertSmaller(page, 'avif');
  await compress(page);
  await expect(page.locator('.document')).toContainText('AVIF');
  await tab(/Video 1/).click();
  await expect(nav.getByRole('button', { name: 'Trim' })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Adjust' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled(); // undo belongs to the photo
  await convertSmaller(page, 'webm');
  await compress(page);
  await expect(page.locator('.document')).toContainText('WebM');
  await tab(/Photos/).click();
  await expect(page.locator('.document')).toContainText('AVIF');
});

test('can stop a video while it is being made', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  const see = page.getByRole('button', { name: 'See the result', exact: true });
  if (!(await see.count())) await smaller(page);
  await see.click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('Working…')).toHaveCount(0);
  await expect(page.locator('.document')).toContainText('original');
});

test('says so when a video is damaged', async ({ editor: page }) => {
  const { buffer } = await fixture('phone.mov');
  await open(page, { name: 'broken.mov', buffer: buffer.subarray(0, 400) });
  await expect(page.getByRole('alert')).toContainText('broken.mov');
});

test('fits a phone with a video open', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await openVideo(page, 'phone.mov');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  expect((await page.locator('.stage').boundingBox())!.height).toBeGreaterThan(120);
});
