import type { Page } from '@playwright/test';
import { expect, open, save, test, tool } from './helpers';
import { fixture, hear, red, watch } from './video-helpers';

// The old-* clips are 2 seconds at 25 frames a second, 320 x 240, with a tone. The left half is red and the right blue,
// and a white box moves 4 pixels to the right with every frame, so a frame out of place shows.
const card = (page: Page) => page.getByRole('region', { name: 'Converting' });
const openOld = async (page: Page, name: string) => {
  await open(page, await fixture(name));
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 25_000 });
  await expect(card(page)).toHaveCount(0);
};
/** Where the box begins in the frame shown at `time`. */
async function box(page: Page, bytes: Buffer, time: number) {
  const points = Array.from({ length: 160 }, (_, i) => [(i + 0.5) / 160, 0.5] as [number, number]);
  const { at } = await watch(page, bytes, time, ...points);
  return at.findIndex(([r, g, b]) => r > 180 && g > 180 && b > 180) * 2;
}
/** Checks the picture, its timing and its sound, and gives the saved file. `lead` is how long after the sound the picture starts. */
async function converted(page: Page, name: string, saved: string, lead = 0, loud = 0.05) {
  await openOld(page, name);
  const file = await save(page);
  expect(file.name).toBe(saved);
  const v = await watch(page, file.bytes, 1.02, [0.25, 0.2], [0.75, 0.2]);
  expect([v.w, v.h, v.sound]).toEqual([320, 240, true]);
  expect(v.duration).toBeGreaterThan(1.9);
  expect(v.duration).toBeLessThan(2.15);
  expect(red(v.at[0])).toBe(true);
  expect(v.at[1][2]).toBeGreaterThan(170);
  for (const frame of [3, 20, 21, 22, 40]) expect(Math.abs((await box(page, file.bytes, lead + frame * 0.04 + 0.02)) - frame * 4), `frame ${frame}`).toBeLessThanOrEqual(3);
  const sound = await hear(page, file.bytes);
  expect(sound.level).toBeGreaterThan(loud);
  return file;
}

test('opens an AVI with DivX picture and MP3 sound', async ({ editor: page }) => {
  // The file itself shows its first frame for two frames' time, as FFmpeg reads it too.
  await converted(page, 'old-divx.avi', 'old-divx.mp4', 0.04);
});
test('opens a WMV', async ({ editor: page }) => {
  await converted(page, 'old.wmv', 'old.mp4', 0.046);
});
test('opens an interlaced DVD recording with wide pixels', async ({ editor: page }) => {
  const file = await converted(page, 'old-dvd.mpg', 'old-dvd.mp4', 0.011);
  // The box moves between the two fields, which shows as a comb on its edge unless they are mixed.
  const { at } = await watch(page, file.bytes, 20 * 0.04 + 0.03, [81.5 / 320, 118.5 / 240], [81.5 / 320, 119.5 / 240]);
  expect(Math.abs(at[0][1] - at[1][1])).toBeLessThan(60);
});
// x264 writes its name into the picture data, which stays only when the data is copied as it is.
// The AC-3 tone is in one of six channels, so it is quieter once mixed down to two, as FFmpeg's own mix is.
for (const [name, saved, lead, loud] of [['old-h264.avi', 'old-h264.mp4', 0, 0.05], ['old-camera.m2ts', 'old-camera.mp4', 0.023, 0.05], ['old-ac3.mkv', 'old-ac3.mp4', 0.006, 0.02]] as const) {
  test(`copies the picture of ${name} without loss`, async ({ editor: page }) => {
    expect((await converted(page, name, saved, lead, loud)).bytes.includes('x264 - core')).toBe(true);
  });
}
test('converts an old format inside an MP4, under another name', async ({ editor: page }) => {
  await converted(page, 'old-mpeg4.mp4', 'old-mpeg4-converted.mp4');
});

test('opens a WMA sound in Audio', async ({ editor: page }) => {
  await open(page, await fixture('old-voice.wma'));
  await expect(page.getByRole('tab', { name: 'Audio 1' })).toHaveAttribute('aria-selected', 'true', { timeout: 25_000 });
  await expect(page.locator('.document')).toContainText(/0:0(2\.0|1\.9)/);
});

test('carries on where a file starts its clock again', async ({ editor: page }) => {
  const one = (await fixture('old-dvd.mpg')).buffer;
  await open(page, { name: 'twice.vob', buffer: Buffer.concat([one, one]) });
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 25_000 });
  const v = await watch(page, (await save(page)).bytes);
  expect(v.duration).toBeGreaterThan(3.8);
  expect(v.duration).toBeLessThan(4.3);
});

test('says plainly that a damaged file cannot be opened', async ({ editor: page }) => {
  const junk = Buffer.from(Array.from({ length: 20_000 }, (_, i) => (i * 7919 + (i >> 5)) & 255));
  for (const head of ['RIFF\0\0\0\0AVI LIST', 'FLV\x01\x05\0\0\0\x09', '\0\0\x01\xba']) {
    await open(page, { name: 'broken.avi', buffer: Buffer.concat([Buffer.from(head, 'latin1'), junk]) });
    await expect(page.getByRole('alert')).toContainText('broken.avi could not be opened.', { timeout: 25_000 });
    await expect(card(page)).toHaveCount(0);
    await page.getByRole('alert').getByRole('button', { name: 'Close' }).click();
  }
  await expect(page.getByRole('slider', { name: 'Position' })).toHaveCount(0);
});

test('opens what there is of a file cut short', async ({ editor: page }) => {
  const whole = (await fixture('old-divx.avi')).buffer;
  await open(page, { name: 'cut.avi', buffer: whole.subarray(0, whole.length / 2) });
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 25_000 });
  const v = await watch(page, (await save(page)).bytes, 0.3);
  expect(v.duration).toBeGreaterThan(0.5);
  expect(v.duration).toBeLessThan(1.6);
});

/** Many recordings in one file, which takes long enough to watch. */
const long = async () => { const one = (await fixture('old-dvd.mpg')).buffer; return { name: 'long.mpg', buffer: Buffer.concat(Array(150).fill(one)) }; };

test('shows how far it is, and stops when asked', async ({ editor: page }) => {
  await open(page, await long());
  await expect(card(page)).toContainText('Converting long.mpg');
  await expect(card(page)).toContainText('first converted');
  await expect.poll(async () => Number(await card(page).getByRole('progressbar').getAttribute('value'))).toBeGreaterThan(0.02);
  for (const [theme, width, height] of [['light', 1280, 800], ['dark', 390, 760]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme });
    await page.screenshot({ path: test.info().outputPath(`converting-${theme}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await card(page).getByRole('button', { name: 'Stop' }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Position' })).toHaveCount(0);
});

test('works on a photo meanwhile', async ({ editor: page }) => {
  await open(page, await long());
  await expect(card(page)).toBeVisible();
  await open(page, await fixture('p3.heic'));
  await expect(page.getByRole('tab', { name: 'Photos 1' })).toBeVisible();
  await tool(page, 'Filters');
  await card(page).getByRole('button', { name: 'Stop' }).click();
  await expect(card(page)).toHaveCount(0);
});

// A converter that is stuck, standing in for the real one: it says nothing, or the same thing again and again.
for (const [what, repeats] of [['silent', false], ['not getting any further', true]] as const) {
  test(`gives up on a conversion that is ${what}`, async ({ page }) => {
    await page.clock.install();
    await page.addInitScript((repeats) => {
      const Real = Worker;
      window.Worker = class extends Real {
        postMessage(message: { wasm?: unknown; file?: unknown }, ...rest: never[]) {
          if (!message?.wasm || !message.file) return super.postMessage(message, ...rest);
          document.documentElement.dataset.stuck = 'yes';
          if (repeats) setInterval(() => this.onmessage?.(new MessageEvent('message', { data: { type: 'progress', share: 0.5, seconds: 1 } })), 1000);
        }
      };
    }, repeats);
    await page.goto('/');
    await open(page, await fixture('old-divx.avi'));
    await expect(page.locator('html[data-stuck]')).toHaveCount(1);
    await page.clock.runFor(45_000);
    await expect(page.getByRole('alert')).toContainText('old-divx.avi could not be opened. It could not be converted.');
    await expect(card(page)).toHaveCount(0);
  });
}

// This file's own times put some pictures earlier than the one before. None of them may be lost.
test('keeps every picture of a file with its times out of order', async ({ editor: page }) => {
  await openOld(page, 'old-xvid.mkv');
  const { bytes } = await save(page);
  // The first table of sample sizes is the picture's, and says how many there are.
  expect(bytes.readUInt32BE(bytes.indexOf('stsz') + 12)).toBe(48); // as many as FFmpeg counts in it
});
