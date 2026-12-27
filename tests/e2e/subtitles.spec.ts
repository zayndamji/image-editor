import type { Page } from '@playwright/test';
import { apply, expect, save, test, tool } from './helpers';
import { openVideo } from './video-helpers';

const srt = '1\n00:00:01,000 --> 00:00:02,000\n████████\n\n2\n00:00:03,000 --> 00:00:03,500\nBye\n';
const openSrt = (page: Page, text = srt, name = 'talk.srt') => page.locator('.options input[type=file]').setInputFiles({ name, mimeType: '', buffer: Buffer.from(text) });
/** The part of the lower middle of a saved video that is white, at a time. */
const white = (page: Page, bytes: Buffer, time: number) => page.evaluate(async ({ data, time }) => {
  const v = document.createElement('video');
  v.muted = true;
  v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'video/mp4' }));
  await new Promise((ok) => { v.onloadeddata = ok; });
  v.currentTime = time;
  await new Promise((ok) => { v.onseeked = ok; });
  const x = new OffscreenCanvas(v.videoWidth, v.videoHeight).getContext('2d')!;
  for (let i = 0; i < 100; i++) { x.drawImage(v, 0, 0); if (x.getImageData(0, 0, 1, 1).data[3]) break; await new Promise((ok) => setTimeout(ok, 20)); }
  const { data: d } = x.getImageData(v.videoWidth * 0.3, v.videoHeight * 0.8, v.videoWidth * 0.4, v.videoHeight * 0.2);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 215 && d[i + 1] > 215 && d[i + 2] > 215) n++;
  return n / (d.length / 4);
}, { data: bytes.toString('base64'), time });

test('opens subtitles and draws them into the video at the right times', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Subtitles');
  await openSrt(page);
  await expect(page.getByLabel('Text of subtitle 1')).toHaveValue('████████');
  expect((await page.locator('.options ol').boundingBox())!.height).toBeGreaterThan(150);
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeInViewport();
  await apply(page);
  const { bytes } = await save(page);
  expect(await white(page, bytes, 0.5)).toBeLessThan(0.02);
  expect(await white(page, bytes, 1.5)).toBeGreaterThan(0.1);
  expect(await white(page, bytes, 2.5)).toBeLessThan(0.02);
});

test('writes subtitles from nothing, and saves SRT and VTT that follow the cuts', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Subtitles');
  await page.getByRole('button', { name: 'Add a subtitle' }).click();
  await page.getByLabel('Text of subtitle 1').fill('Hello');
  await page.getByLabel('Subtitle 1 from').fill('2');
  await page.getByLabel('Subtitle 1 from').blur();
  await page.getByLabel('Subtitle 1 until').fill('3');
  await page.getByLabel('Subtitle 1 until').blur();
  await apply(page);
  expect((await save(page, 'Save as SRT')).bytes.toString()).toBe('1\n00:00:02,000 --> 00:00:03,000\nHello\n');
  await tool(page, 'Trim');
  await page.getByLabel('Start', { exact: true }).first().fill('1');
  await page.getByLabel('Start', { exact: true }).first().blur();
  await apply(page);
  await tool(page, 'Subtitles');
  const vtt = await save(page, 'Save as VTT');
  expect(vtt.name).toBe('phone.vtt');
  expect(vtt.bytes.toString()).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello\n');
});

test('moves all subtitles together, and can leave the picture alone', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Subtitles');
  await openSrt(page);
  await page.getByLabel('Move all by').fill('0.5');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByLabel('Subtitle 1 from')).toHaveValue('0:01.5');
  await page.getByLabel('Draw them into the video').uncheck();
  await apply(page);
  expect((await save(page)).name).toBe('phone-edited.mov'); // copied, not encoded again
});

test('says so when a file has no subtitles in it', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Subtitles');
  await openSrt(page, 'Dear friend,', 'letter.srt');
  await expect(page.getByRole('alert')).toContainText('letter.srt');
});
