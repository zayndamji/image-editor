import type { Page } from '@playwright/test';
import { apply, drag, expect, look, open, save, test, tool } from './helpers';

/** Gray, with a black blemish in the middle and a red square at the top left. */
async function blemished(page: Page) {
  return Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(300, 300), x = c.getContext('2d')!;
    x.fillStyle = '#808080'; x.fillRect(0, 0, 300, 300);
    x.fillStyle = '#000'; x.beginPath(); x.arc(150, 150, 7, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#e00000'; x.fillRect(30, 30, 60, 60);
    return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }));
}
async function start(page: Page) {
  await open(page, { name: 'a.png', buffer: await blemished(page) });
  await tool(page, 'Clone, heal and erase');
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
}
const fill = async (page: Page, name: string, value: string) => { await page.getByLabel(`${name} value`).fill(value); await page.getByLabel(`${name} value`).press('Tab'); };
const brush = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const saved = async (page: Page, ...points: [number, number][]) => (await look(page, (await save(page)).bytes, ...points)).at;
const strokes = (page: Page, n: number) => expect(page.getByText(new RegExp(`^${n} stroke`))).toBeVisible();

test('heals a spot with a tap, and undo brings it back', async ({ editor: page }) => {
  await start(page);
  await fill(page, 'Brush size', '10');
  await drag(page, [0.5, 0.5]);
  await strokes(page, 1);
  await apply(page);
  let at = await saved(page, [0.5, 0.5], [0.5, 0.52]);
  expect(at.map((p) => Math.abs(p[0] - 128) < 4)).toEqual([true, true]);
  await page.getByRole('button', { name: 'Undo' }).click();
  // Nothing is edited now, so there is nothing to save, and the preview shows the spot again.
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect.poll(() => page.getByLabel(/^Preview of/).evaluate((c: HTMLCanvasElement) => {
    const x = new OffscreenCanvas(c.width, c.height).getContext('2d')!;
    x.drawImage(c, 0, 0);
    return x.getImageData(c.width / 2, c.height / 2, 1, 1).data[0];
  })).toBeLessThan(10);
  await page.getByRole('button', { name: 'Redo' }).click();
  expect(Math.abs((await saved(page, [0.5, 0.5]))[0][0] - 128)).toBeLessThan(4);
});

test('clones from a chosen spot along a stroke', async ({ editor: page }) => {
  await start(page);
  await brush(page, 'Clone');
  await fill(page, 'Brush size', '10');
  await fill(page, 'Edge sharpness', '100');
  await expect(page.getByText('Tap the image where to copy from.')).toBeVisible();
  await drag(page, [0.2, 0.2]); // the red square
  await drag(page, [0.6, 0.8], [0.7, 0.8]);
  await strokes(page, 1);
  await apply(page);
  const at = await saved(page, [0.6, 0.8], [0.66, 0.8], [0.6, 0.6], [0.2, 0.2]);
  expect(at.map((p) => p[0] > 200 && p[1] < 20)).toEqual([true, true, false, true]);
});

test('lightens, darkens and erases where painted', async ({ editor: page }) => {
  await start(page);
  await fill(page, 'Brush size', '10');
  for (const [name, y] of [['Lighten', 0.6], ['Darken', 0.75], ['Erase', 0.9]] as const) {
    await brush(page, name);
    await drag(page, [0.2, y], [0.8, y]);
  }
  await strokes(page, 3);
  await apply(page);
  const at = await saved(page, [0.5, 0.6], [0.5, 0.75], [0.5, 0.9], [0.5, 0.4]);
  expect(at[0][0]).toBeGreaterThan(145);
  expect(at[1][0]).toBeLessThan(110);
  expect(at[2][3]).toBe(0);
  expect(at[3]).toEqual([128, 128, 128, 255]);
  await page.getByRole('button', { name: 'Remove the last stroke' }).click();
  await apply(page);
  expect((await saved(page, [0.5, 0.9]))[0][3]).toBe(255);
});

test('paints with the keyboard', async ({ editor: page }) => {
  await start(page);
  await brush(page, 'Erase');
  await fill(page, 'Brush size', '20');
  const area = page.getByRole('application', { name: /^Brush/ });
  await area.focus();
  for (let i = 0; i < 2; i++) await area.press('Shift+ArrowDown');
  await area.press('Space');
  await strokes(page, 1);
  await apply(page);
  const at = await saved(page, [0.5, 0.9], [0.5, 0.5]);
  expect([at[0][3], at[1][3]]).toEqual([0, 255]);
});

test('paints with a finger on a phone, and the crop view shows it', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await start(page);
  await brush(page, 'Erase');
  await fill(page, 'Brush size', '30');
  await drag(page, [0.1, 0.9], [0.9, 0.9]);
  await apply(page);
  expect((await saved(page, [0.5, 0.9]))[0][3]).toBe(0);
  await tool(page, 'Crop');
  await expect.poll(() => page.locator('canvas').first().evaluate((c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect(), box = document.querySelector('.crop')!.getBoundingClientRect(), d = devicePixelRatio;
    return c.getContext('2d')!.getImageData((box.left - r.left + box.width / 2) * d, (box.top - r.top + box.height * 0.9) * d, 1, 1).data[3];
  })).toBe(0);
});
