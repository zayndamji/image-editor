import type { Page } from '@playwright/test';
import { apply, expect, save, test, tool } from './helpers';
import { openVideo, watch } from './video-helpers';

/** How far two pictures are apart: the average difference, and the part of the pixels that differ clearly. */
const compare = (page: Page, a: Buffer, b: Buffer) => page.evaluate(async ([a, b]) => {
  const read = async (s: string) => {
    const m = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))])), x = new OffscreenCanvas(m.width, m.height).getContext('2d')!;
    x.drawImage(m, 0, 0);
    return x.getImageData(0, 0, m.width, m.height);
  };
  const [p, q] = [await read(a), await read(b)];
  let sum = 0, far = 0;
  for (let i = 0; i < p.data.length; i++) { const d = Math.abs(p.data[i] - q.data[i]); sum += d; if (d > 12) far++; }
  return { same: p.width === q.width && p.height === q.height, mean: sum / p.data.length, far: far / p.data.length };
}, [a.toString('base64'), b.toString('base64')]);
const slide = async (page: Page, name: string, value: number) => { const box = page.getByLabel(`${name} value`); if (!(await box.isVisible())) await page.getByText('More', { exact: true }).click(); await box.fill(String(value)); await box.blur(); };
const press = (name: string) => (page: Page) => page.getByRole('button', { name, exact: true }).click();

const cases: [string, string, (page: Page) => Promise<void>][] = [
  ['Adjust color', 'color', async (p) => { for (const [n, v] of [['Brightness', 20], ['Contrast', 15], ['Highlights', -40], ['Shadows', 50], ['Saturation', 30], ['Warmth', 20], ['Hue', 25]] as const) await slide(p, n, v); }],
  ['Adjust color', 'exposure, ends, tint and vibrance', async (p) => { for (const [n, v] of [['Exposure', 30], ['Whites', 30], ['Blacks', -30], ['Tint', 25], ['Vibrance', 70]] as const) await slide(p, n, v); }],
  ['Blur and sharpen', 'blur', (p) => slide(p, 'Blur', 60)],
  ['Blur and sharpen', 'sharpen', (p) => slide(p, 'Sharpen', 50)],
  ['Blur and sharpen', 'pixelate and dark edges', async (p) => { await slide(p, 'Pixelate', 40); await slide(p, 'Dark edges', 70); }],
  ['Blur and sharpen', 'glow', (p) => slide(p, 'Glow', 70)],
  ['Looks', 'filter preset', async (p) => { await press('Vintage')(p); await slide(p, 'Filter strength', 80); }],
  ...['Grayscale', 'Sepia', 'Invert', 'Black and white', 'Fewer colors', 'Duotone', 'Solarize', 'Halftone', 'Glitch', 'Emboss', 'Edges'].map((n): typeof cases[number] => ['Looks', n, press(n)]),
];

test.describe('looks the same on a video as on a photo', () => {
  for (const [name, what, change] of cases) test(what, async ({ editor: page }) => {
    await openVideo(page, 'phone.mov');
    await tool(page, 'Save frames');
    await page.getByRole('button', { name: 'Open as an image' }).click();
    await expect(page.locator('.document')).toContainText('PNG, 240 × 320');
    await tool(page, name);
    await change(page);
    await apply(page);
    const photo = (await save(page)).bytes;
    await page.getByRole('tab', { name: /Video/ }).click();
    await tool(page, name);
    await change(page);
    await apply(page);
    await tool(page, 'Save frames');
    const video = (await save(page, 'Save this frame')).bytes, d = await compare(page, photo, video);
    expect(d.same).toBe(true);
    expect(d.mean).toBeLessThan(what === 'Black and white' ? 3 : 1.5);
    expect(d.far).toBeLessThan(0.02);
  });
});

test('a curve and a look reach the saved video, and the space around it stays clean', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('exact');
  await page.getByLabel('Width', { exact: true }).fill('320');
  await page.getByLabel('Height', { exact: true }).fill('320');
  await page.getByLabel('If the shape differs').selectOption('contain');
  await page.getByLabel('Space color').fill('#ff0000');
  await apply(page);
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Grayscale', exact: true }).click();
  await apply(page);
  await tool(page, 'Blur and sharpen');
  await slide(page, 'Blur', 50);
  await apply(page);
  const { at } = await watch(page, (await save(page)).bytes, 1, [0.03, 0.5], [0.3, 0.5]);
  expect(at[0][0]).toBeGreaterThan(200);
  expect(at[0][1]).toBeLessThan(60);
  expect(Math.max(...at[1].slice(0, 3)) - Math.min(...at[1].slice(0, 3))).toBeLessThan(8);
});

test('grain changes from frame to frame', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Blur and sharpen');
  await slide(page, 'Grain', 80);
  await apply(page);
  await tool(page, 'Save frames');
  const one = (await save(page, 'Save this frame')).bytes;
  await page.getByRole('slider', { name: 'Position' }).focus();
  await page.keyboard.press('ArrowRight');
  const two = (await save(page, 'Save this frame')).bytes;
  expect((await compare(page, one, two)).mean).toBeGreaterThan(8);
});
