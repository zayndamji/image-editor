import type { Page } from '@playwright/test';
import { apply, expect, save, test, tool } from './helpers';
import { hear, openVideo, watch } from './video-helpers';

/** A WAV of a steady tone. */
function tone(hz: number, seconds: number, rate = 44_100) {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * Math.PI * 2 * hz) * 16_000), 44 + i * 2);
  return b;
}
/** How strong one pitch is in a part of a saved file's sound. */
const pitch = (page: Page, bytes: Buffer, hz: number, from: number, to: number) => page.evaluate(async ({ data, hz, from, to }) => {
  const b = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer), d = b.getChannelData(0).subarray(from * 48_000, to * 48_000);
  let re = 0, im = 0;
  d.forEach((v, i) => { const a = (i / 48_000) * Math.PI * 2 * hz; re += v * Math.cos(a); im += v * Math.sin(a); });
  return (Math.hypot(re, im) * 2) / d.length;
}, { data: bytes.toString('base64'), hz, from, to });
const add = (page: Page, hz: number, seconds: number) => page.locator('.options input[type=file]').setInputFiles({ name: 'music.wav', mimeType: 'audio/wav', buffer: tone(hz, seconds) });
const fill = async (page: Page, label: string, value: string) => { const box = page.getByLabel(label, { exact: true }); await box.fill(value); await box.blur(); };

test('adds music from a chosen moment, and leaves the picture as it is', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Music and voice');
  await add(page, 3000, 1);
  await fill(page, 'Starts at', '1.5');
  await apply(page);
  const out = await save(page);
  expect(out.name).toBe('phone-edited.mov');
  expect(await watch(page, out.bytes)).toMatchObject({ w: 240, h: 320, sound: true });
  expect(Math.abs((await hear(page, out.bytes)).seconds - 4)).toBeLessThan(0.1);
  expect(await pitch(page, out.bytes, 3000, 0.3, 1.3)).toBeLessThan(0.02);
  expect(await pitch(page, out.bytes, 3000, 1.6, 2.4)).toBeGreaterThan(0.35);
  expect(await pitch(page, out.bytes, 3000, 2.7, 3.7)).toBeLessThan(0.02);
});

test('repeats music under a silent, cut video, quieter and faded', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Trim');
  await page.getByLabel('Start', { exact: true }).first().fill('1');
  await page.getByLabel('Start', { exact: true }).first().blur();
  await apply(page);
  await tool(page, 'Music and voice');
  await add(page, 2000, 0.7);
  await page.getByLabel('Repeat until the end').check();
  await fill(page, 'Volume value', '-6');
  await fill(page, 'Fade out value', '1');
  await page.getByLabel("Remove the video's own sound").check();
  await apply(page);
  const { bytes } = await save(page);
  expect(Math.abs((await hear(page, bytes)).seconds - 3)).toBeLessThan(0.1);
  const loud = await pitch(page, bytes, 2000, 0.8, 1.3);
  expect(loud).toBeGreaterThan(0.2);
  expect(loud).toBeLessThan(0.29);
  expect(await pitch(page, bytes, 2000, 2.6, 2.95)).toBeLessThan(loud * 0.5);
});

test('compresses a video with music, to WebM', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Music and voice');
  await add(page, 3000, 10);
  await apply(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.locator('.document')).toContainText('WebM', { timeout: 25_000 });
  const { bytes } = await save(page);
  expect(Math.abs((await watch(page, bytes)).duration - 4)).toBeLessThan(0.1);
  expect(await pitch(page, bytes, 3000, 1, 3)).toBeGreaterThan(0.3);
});

test('refuses a file without sound', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Music and voice');
  await page.locator('.options input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: '', buffer: Buffer.from('hello') });
  await expect(page.getByRole('alert')).toContainText('notes.txt');
});
