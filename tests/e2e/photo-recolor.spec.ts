import type { Page } from '@playwright/test';
import { apply, expect, look, open, picture, save, test, tool } from './helpers';

/** White and black halves over a clear bottom half. */
const two = async (page: Page) => Buffer.from(await page.evaluate(async () => {
  const c = new OffscreenCanvas(200, 200), x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 100, 100);
  x.fillStyle = '#000'; x.fillRect(100, 0, 100, 100);
  x.fillStyle = '#d00'; x.fillRect(50, 25, 100, 50);
  return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
}));
const file = async (page: Page, ...points: [number, number][]) => { await apply(page); return (await look(page, (await save(page)).bytes, ...points)).at; };

test('replaces one color with another', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await two(page) });
  await tool(page, 'Replace a color');
  await page.getByLabel('Replace a color', { exact: true }).check();
  await page.getByLabel('Color to replace').fill('#dd0000');
  await page.getByLabel('New color').fill('#00ff00');
  const at = await file(page, [0.5, 0.25], [0.1, 0.1]);
  expect(at[0].slice(0, 3)).toEqual([0, 255, 0]);
  expect(at[1].slice(0, 3)).toEqual([255, 255, 255]);
});

test('clears two colors, and puts a gradient or a picture behind', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await two(page) });
  await tool(page, 'Transparency');
  await page.getByLabel('Make one color transparent').check();
  await page.getByRole('button', { name: 'Add another color' }).click();
  await page.getByLabel('Also remove 1').fill('#000000');
  let at = await file(page, [0.05, 0.05], [0.95, 0.05], [0.5, 0.25]);
  expect([at[0][3], at[1][3], at[2][3]]).toEqual([0, 0, 255]);
  await page.getByLabel('Behind clear areas').selectOption('gradient');
  await page.getByLabel('Fill color').fill('#ff0000');
  await page.getByLabel('Second color').fill('#0000ff');
  at = await file(page, [0.05, 0.02], [0.05, 0.98]);
  expect(at[0][0] > 230 && at[0][2] < 25).toBe(true);
  expect(at[1][2] > 230 && at[1][0] < 25).toBe(true);
  const green = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#00ff00"/></svg>');
  await page.getByLabel('Use a picture as background').setInputFiles({ name: 'b.svg', mimeType: 'image/svg+xml', buffer: green });
  at = await file(page, [0.05, 0.98]);
  expect(at[0].slice(0, 3)).toEqual([0, 255, 0]);
});
