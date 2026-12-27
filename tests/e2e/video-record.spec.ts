import type { Page } from '@playwright/test';
import { expect, save, test, tool } from './helpers';
import { hear, watch } from './video-helpers';

// The browser's made-up camera shows a green picture with a moving mark, and its microphone beeps.
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--auto-select-desktop-capture-source=Entire screen'] } });
/** Every camera, microphone and screen the page was given, to see whether it lets go of them. */
const noted = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { tracks: MediaStreamTrack[] }, m = navigator.mediaDevices;
  w.tracks = [];
  for (const name of ['getUserMedia', 'getDisplayMedia'] as const) { const real = m[name].bind(m); m[name] = async (o?: MediaStreamConstraints) => { const s = await real(o); w.tracks.push(...s.getTracks()); return s; }; }
});
const live = (page: Page) => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((t) => t.readyState === 'live').length);
const begin = async (page: Page) => { await noted(page); await page.reload(); await page.getByRole('tab', { name: 'Video' }).click(); await page.getByRole('button', { name: 'Record a video' }).click(); };
const wait = (page: Page, text: string) => expect(page.getByTestId('recorded')).toContainText(text, { timeout: 8000 });

test('records the webcam with sound, only when asked, and lets go of it', async ({ editor: page }) => {
  await begin(page);
  expect(await live(page)).toBe(0);
  await page.getByLabel('The webcam', { exact: true }).check();
  await page.getByLabel('Microphone').check();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await wait(page, '0:02');
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Stop and keep' }).click();
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 10_000 });
  expect(await live(page)).toBe(0);
  const out = await save(page), seen = await watch(page, out.bytes, 1, [0.5, 0.5]);
  expect(out.name).toBe('recording.webm');
  expect(seen.duration).toBeGreaterThan(1.5); // a plain recording says it is endless
  expect(seen.duration).toBeLessThan(4);
  expect((await hear(page, out.bytes)).level).toBeGreaterThan(0.05);
});

test('records the screen with the webcam in a corner', async ({ editor: page }) => {
  await begin(page);
  await page.getByLabel('The screen, with the webcam in a corner').check();
  await page.getByLabel('Webcam corner').selectOption('top-left');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await wait(page, '0:01');
  await page.getByRole('button', { name: 'Stop and keep' }).click();
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 10_000 });
  expect(await live(page)).toBe(0);
  const { at } = await watch(page, (await save(page)).bytes, 0.8, [0.05, 0.08]);
  expect(at[0][1]).toBeGreaterThan(at[0][0] + 40); // the camera's green
});

test('throws a recording away', async ({ editor: page }) => {
  await begin(page);
  await page.getByLabel('The webcam', { exact: true }).check();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await wait(page, '0:00');
  await page.getByRole('button', { name: 'Throw away' }).click();
  expect(await live(page)).toBe(0);
  await expect(page.getByRole('heading', { name: 'Open a video to start' })).toBeVisible();
});
