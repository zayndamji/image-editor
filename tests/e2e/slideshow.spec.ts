import type { Page } from '@playwright/test';
import { apply, expect, open, save, test, tool } from './helpers';
import { hear, watch } from './video-helpers';

const plain = async (page: Page, w: number, h: number, color: string) => Buffer.from(await page.evaluate(async ({ w, h, color }) => {
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d')!;
  x.fillStyle = color; x.fillRect(0, 0, w, h);
  return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
}, { w, h, color }));

test('makes a video of photos with their edits, fades and music', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await plain(page, 600, 300, '#0000ff') }, { name: 'b.png', buffer: await plain(page, 300, 600, '#00ff00') });
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Invert', exact: true }).click(); // only the first, which turns yellow
  await apply(page);
  await tool(page, 'Slideshow');
  for (const [name, value] of [['Time per image', '1.5'], ['Fade length', '0.5']]) { await page.getByLabel(`${name} value`).fill(value); await page.getByLabel(`${name} value`).blur(); }
  await page.getByLabel(/^Size/).selectOption('1080x1080');
  await page.getByLabel('Around images of another shape').selectOption('white');
  await expect(page.getByText('0:02.5 long')).toBeVisible();
  const n = 8000 * 1, wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16_000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.sin(i / 3) * 12_000), 44 + i * 2);
  await page.locator('.options input[type=file]').setInputFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: wav });
  await expect(page.getByText('song.wav')).toBeVisible();
  await page.getByRole('button', { name: 'Make a video of 2 images' }).click();
  await expect(page.getByRole('tab', { name: 'Video 1' })).toHaveAttribute('aria-selected', 'true', { timeout: 28_000 });
  const { name, bytes } = await save(page), at = async (t: number, ...p: [number, number][]) => (await watch(page, bytes, t, ...p)).at;
  expect(name).toBe('slideshow.mp4');
  const seen = await watch(page, bytes);
  expect(seen).toMatchObject({ w: 1080, h: 1080, sound: true });
  expect(Math.abs(seen.duration - 2.5)).toBeLessThan(0.1);
  const [first, edge] = await at(0.5, [0.5, 0.5], [0.5, 0.05]);
  expect(first[0]).toBeGreaterThan(200); expect(first[1]).toBeGreaterThan(200); expect(first[2]).toBeLessThan(60);
  expect(Math.min(...edge)).toBeGreaterThan(230);
  const [last] = await at(2.2, [0.5, 0.5]);
  expect(last[1]).toBeGreaterThan(200); expect(last[0]).toBeLessThan(60);
  expect((await hear(page, bytes)).level).toBeGreaterThan(0.2);
});
