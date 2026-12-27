import type { Page } from '@playwright/test';
import { apply, expect, look, open, picture, save, test, tool } from './helpers';

const slide = async (page: Page, name: string, value: number) => { const box = page.getByLabel(`${name} value`); await box.fill(String(value)); await box.blur(); };
async function start(page: Page) {
  await open(page, { name: 'a.png', buffer: await picture(page, 200, 100, 'image/png') });
  await tool(page, 'Border and corners');
}
const file = async (page: Page, ...points: [number, number][]) => { await apply(page); return look(page, (await save(page)).bytes, ...points); };

test('borders one side and rounds one corner', async ({ editor: page }) => {
  await start(page);
  await page.getByLabel('Border color').fill('#00ff00');
  await page.getByText('Each side and corner').click();
  await slide(page, 'Bottom border', 20);
  await slide(page, 'Top left corner', 40);
  const r = await file(page, [0.5, 0.95], [0.005, 0.005], [0.995, 0.005]);
  expect([r.w, r.h]).toEqual([200, 120]);
  expect(r.at[0].slice(0, 3)).toEqual([0, 255, 0]);
  expect([r.at[1][3], r.at[2][3]]).toEqual([0, 255]);
});

test('casts a shadow onto the space around', async ({ editor: page }) => {
  await start(page);
  await slide(page, 'Shadow', 60);
  const r = await file(page, [0.5, 0.96], [0.005, 0.005]);
  expect(r.w).toBeGreaterThan(200);
  expect(r.at[0][0]).toBeLessThan(235); // grey under the picture
  expect(r.at[1][0]).toBeGreaterThan(245);
});

test('applies a ready-made frame, which can be undone', async ({ editor: page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Polaroid' }).click();
  const r = await file(page);
  expect(r.h - 100).toBeGreaterThan((r.w - 200) * 1.3);
  await page.getByRole('button', { name: 'None', exact: true }).click();
  expect(await file(page)).toMatchObject({ w: 200, h: 100 });
});
