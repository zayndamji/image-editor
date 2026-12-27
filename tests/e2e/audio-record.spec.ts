import type { Page } from '@playwright/test';
import { expect, save, test, tool } from './helpers';

test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

/** Notes every microphone track the page gets, so a test can see whether it was let go. */
const watch = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { tracks: MediaStreamTrack[]; asked: number };
  w.tracks = [];
  w.asked = 0;
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { w.asked++; const s = await real(c); w.tracks.push(...s.getTracks()); return s; };
});
const state = (page: Page) => page.evaluate(() => { const w = window as unknown as { tracks: MediaStreamTrack[]; asked: number }; return { asked: w.asked, live: w.tracks.filter((t) => t.readyState === 'live').length }; });

test.beforeEach(async ({ page }) => { await watch(page); await page.reload(); });

test('records only after a click, pauses, and lets go of the microphone', async ({ editor: page }) => {
  await page.reload();
  await page.getByRole('tab', { name: 'Audio' }).click();
  await tool(page, 'Record');
  expect(await state(page)).toEqual({ asked: 0, live: 0 });
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('meter', { name: 'Microphone level' })).toBeVisible();
  await expect.poll(async () => Number(await page.getByRole('meter').getAttribute('aria-valuenow'))).toBeGreaterThan(5);
  await expect(page.getByTestId('recorded')).toContainText('0:01', { timeout: 5000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await page.getByTestId('recorded').textContent();
  await page.waitForTimeout(600);
  expect(await page.getByTestId('recorded').textContent()).toBe(paused);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Stop and keep' }).click();
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible();
  expect(await state(page)).toEqual({ asked: 1, live: 0 });
  const { name, bytes } = await save(page);
  expect(name).toBe('recording.ogg');
  expect(bytes.length).toBeGreaterThan(5000);
});

test('can throw a recording away, and stops when the tool is left', async ({ editor: page }) => {
  await page.reload();
  await page.getByRole('tab', { name: 'Audio' }).click();
  await tool(page, 'Record');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.getByRole('button', { name: 'Throw away' }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
  expect((await state(page)).live).toBe(0);
  await expect(page.getByRole('slider', { name: 'Position' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByTestId('recorded')).toContainText('0:01', { timeout: 5000 });
  await page.getByRole('tab', { name: 'Text' }).click();
  await expect.poll(async () => (await state(page)).live).toBe(0);
  await expect(page.getByRole('tab', { name: 'Audio 1' })).toBeVisible();
});

test('says plainly when the microphone is not allowed', async ({ editor: page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
  await page.reload();
  await page.getByRole('tab', { name: 'Audio' }).click();
  await page.getByRole('button', { name: 'Record from the microphone' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('alert')).toContainText('did not allow the microphone');
});
