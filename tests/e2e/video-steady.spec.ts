import type { Page } from '@playwright/test';
import { apply, expect, save, test, tool } from './helpers';
import { fixture } from './video-helpers';

/** How far the red mark jumps from frame to frame, in shares of the width. */
const jumps = (page: Page, bytes: Buffer) => page.evaluate(async (data) => {
  const v = document.createElement('video');
  v.muted = true;
  v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'video/webm' }));
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('not playable')); });
  const x = new OffscreenCanvas(v.videoWidth, v.videoHeight).getContext('2d', { willReadFrequently: true })!, at: [number, number][] = [];
  for (let i = 5; i < 55; i++) {
    v.currentTime = (i + 0.5) / 30;
    await new Promise((ok) => { v.onseeked = ok; });
    await new Promise((ok) => setTimeout(ok, 15));
    x.drawImage(v, 0, 0);
    const { data: d, width } = x.getImageData(0, 0, v.videoWidth, v.videoHeight);
    let n = 0, sx = 0, sy = 0;
    for (let k = 0; k < d.length; k += 4) if (d[k] > 200 && d[k + 1] < 60 && d[k + 2] < 60) { n++; sx += (k / 4) % width; sy += Math.floor(k / 4 / width); }
    if (n) at.push([sx / n / width, sy / n / width]);
  }
  return at.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - at[i][0], p[1] - at[i][1]), 0) / (at.length - 1);
}, bytes.toString('base64'));

test('takes the shaking out of a video', async ({ editor: page }) => {
  // Two seconds of a made-up scene with a red mark, seen by a camera that shakes by up to 9 pixels of 480.
  const { buffer } = await fixture('shaky.webm'), before = await jumps(page, buffer);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'shaky.webm', mimeType: '', buffer });
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible();
  await tool(page, 'Steady the picture');
  await page.getByRole('button', { name: 'Measure the shaking' }).click();
  await expect(page.getByLabel('Smoothness value')).toBeVisible({ timeout: 20_000 });
  await apply(page);
  await tool(page, 'Compress and convert');
  await page.getByLabel('Format').selectOption('webm');
  await page.getByLabel('Quality value').fill('90');
  await page.getByLabel('Quality value').blur();
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.locator('.document')).toContainText(/smaller|larger|size/i, { timeout: 25_000 });
  const after = await jumps(page, (await save(page)).bytes);
  expect(before).toBeGreaterThan(0.015);
  expect(after).toBeLessThan(before * 0.15);
});
