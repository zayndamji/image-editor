import type { Page } from '@playwright/test';
import { apply, drag, expect, look, open, picture, save, test, tool } from './helpers';

/** A white page seen at a slant on black, with a red mark near its top left corner. */
async function slanted(page: Page) {
  return Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(400, 400), x = c.getContext('2d')!;
    x.fillStyle = '#000'; x.fillRect(0, 0, 400, 400);
    const shape = (color: string, ...points: number[][]) => {
      x.fillStyle = color; x.beginPath();
      for (const [a, b] of points) x.lineTo(a, b);
      x.fill();
    };
    shape('#fff', [120, 80], [280, 80], [360, 320], [40, 320]);
    shape('#f00', [125, 85], [170, 85], [160, 120], [112, 120]);
    return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }));
}
async function start(page: Page, name: string) {
  await open(page, { name: 'a.png', buffer: await slanted(page) });
  await tool(page, name);
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
}
const white = (p: number[]) => p[0] > 240 && p[1] > 240 && p[2] > 240 && p[3] === 255;
const fill = async (page: Page, name: string, value: string) => { await page.getByLabel(`${name} value`).fill(value); await page.getByLabel(`${name} value`).press('Tab'); };

test('straightens a page by its four corners and keeps only it', async ({ editor: page }) => {
  await start(page, 'Straighten perspective');
  // The handles start a tenth in from the sides.
  for (const [from, to] of [[[0.1, 0.1], [0.3, 0.2]], [[0.9, 0.1], [0.7, 0.2]], [[0.9, 0.9], [0.9, 0.8]], [[0.1, 0.9], [0.1, 0.8]]] as [number, number][][]) await drag(page, from, to);
  await expect(page.getByLabel(/Keep only what is inside/)).toBeChecked();
  await apply(page);
  const { w, h, at } = await look(page, (await save(page)).bytes, [0.01, 0.01], [0.99, 0.01], [0.99, 0.99], [0.01, 0.99], [0.08, 0.05], [0.5, 0.5]);
  expect(Math.abs(w - 240)).toBeLessThan(6);
  expect(Math.abs(h - 253)).toBeLessThan(6);
  expect([at[1], at[2], at[3], at[5]].map(white)).toEqual([true, true, true, true]);
  expect([at[4][0] > 240, at[4][1] < 30]).toEqual([true, true]);
});

test('moves a corner with the keyboard, and shows the result on a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await start(page, 'Straighten perspective');
  const corner = page.getByRole('button', { name: /^Top left corner/ });
  await corner.focus();
  await corner.press('Shift+ArrowRight');
  await corner.press('ArrowDown');
  await page.getByRole('button', { name: 'Result' }).click();
  await expect(corner).toHaveCount(0);
  await apply(page);
  const { w } = await look(page, (await save(page)).bytes);
  expect(w).toBeLessThan(320);
  expect(w).toBeGreaterThan(260);
});

test('skews, leaving clear what comes from outside, and keeps the size', async ({ editor: page }) => {
  await start(page, 'Skew, swirl and wave');
  await fill(page, 'Skew across', '100');
  await apply(page);
  const { w, h, at } = await look(page, (await save(page)).bytes, [0.01, 0.99], [0.99, 0.01], [0.5, 0.5]);
  expect([w, h]).toEqual([400, 400]);
  expect([at[0][3], at[1][3], white(at[2])]).toEqual([0, 0, true]);
});

test('swirls, waves and bends', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 400, 400, 'image/png') });
  await tool(page, 'Skew, swirl and wave');
  const points: [number, number][] = [[0.31, 0.3], [0.5, 0.2], [0.21, 0.75], [0.33, 0.55]];
  const seen: string[] = [];
  for (const [name, value] of [['Swirl', '100'], ['Wave', '100'], ['Fisheye', '80'], ['Fisheye', '-80']]) {
    await fill(page, name, value);
    await apply(page);
    seen.push(JSON.stringify((await look(page, (await save(page)).bytes, ...points)).at));
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
  }
  expect(new Set(seen).size).toBe(4);
});

test('crops the straightened picture, not the one before', async ({ editor: page }) => {
  await start(page, 'Skew, swirl and wave');
  await fill(page, 'Skew across', '100');
  await apply(page);
  await tool(page, 'Crop');
  // Clear in the bottom left corner of the picture to crop, since it shows the skew.
  await expect.poll(() => page.locator('canvas').first().evaluate((c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect(), box = document.querySelector('.crop')!.getBoundingClientRect(), d = devicePixelRatio;
    return c.getContext('2d')!.getImageData((box.left - r.left + 4) * d, (box.bottom - r.top - 4) * d, 1, 1).data[3];
  })).toBe(0);
});
