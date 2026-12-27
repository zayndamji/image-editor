import type { Page } from '@playwright/test';
import { apply, expect, look, open, picture, save, test, tool } from './helpers';

async function drag(page: Page, ...points: [number, number][]) {
  const box = (await page.getByLabel(/^Preview of/).boundingBox())!, at = ([x, y]: [number, number]) => [box.x + x * box.width, box.y + y * box.height] as const;
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...at(p), { steps: 4 });
  await page.mouse.up();
}
async function start(page: Page) {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 300, 'image/png') });
  await tool(page, 'Hide an area');
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
}
const black = (p: number[]) => p[0] + p[1] + p[2] < 20;

test('covers an oval, leaving the corners of its box', async ({ editor: page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Oval', exact: true }).click();
  await drag(page, [0.2, 0.2], [0.8, 0.8]);
  await apply(page);
  const { at } = await look(page, (await save(page)).bytes, [0.5, 0.5], [0.23, 0.23]);
  expect([black(at[0]), black(at[1])]).toEqual([true, false]);
});

test('covers a freehand shape, which can then be moved', async ({ editor: page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Freehand' }).click();
  await drag(page, [0.1, 0.1], [0.6, 0.1], [0.1, 0.6]); // a triangle
  await apply(page);
  let { at } = await look(page, (await save(page)).bytes, [0.2, 0.2], [0.5, 0.5]);
  expect([black(at[0]), black(at[1])]).toEqual([true, false]);
  await drag(page, [0.2, 0.2], [0.5, 0.5]);
  await apply(page);
  ({ at } = await look(page, (await save(page)).bytes, [0.15, 0.15], [0.45, 0.45]));
  expect([black(at[0]), black(at[1])]).toEqual([false, true]);
});
