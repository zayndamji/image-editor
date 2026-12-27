import type { Page } from '@playwright/test';
import { apply, expect, look, open, picture, save, test, tool } from './helpers';

async function start(page: Page, name: string) {
  await open(page, { name: 'a.png', buffer: await picture(page, 400, 400, 'image/png', true) });
  await tool(page, name);
}
const click = async (page: Page, x: number, y: number) => {
  const box = (await page.getByLabel(/^Preview of/).boundingBox())!;
  await page.mouse.click(box.x + x * box.width, box.y + y * box.height);
};
const file = async (page: Page, ...points: [number, number][]) => { await apply(page); return (await look(page, (await save(page)).bytes, ...points)).at; };

test('places numbered markers that count up', async ({ editor: page }) => {
  await start(page, 'Draw and annotate');
  await page.getByRole('button', { name: 'Numbered step' }).click();
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
  await click(page, 0.75, 0.25);
  await click(page, 0.75, 0.75);
  const [one, two, empty] = await file(page, [0.75, 0.225], [0.75, 0.725], [0.75, 0.5]);
  expect([one.slice(0, 3), two.slice(0, 3), empty[3]]).toEqual([[229, 37, 42], [229, 37, 42], 0]);
});

test('adds a speech bubble with a tail, and a sticker', async ({ editor: page }) => {
  await start(page, 'Text');
  await page.getByRole('button', { name: 'Add speech bubble' }).click();
  await page.getByLabel('Text', { exact: true }).fill('Hi');
  const [side, below] = await file(page, [0.5, 0.455], [0.47, 0.585]);
  expect(side.slice(0, 3)).toEqual([255, 255, 255]);
  expect(below[3]).toBe(255); // the tail hangs under the box
  await page.getByRole('button', { name: 'Remove this text' }).click();
  await page.getByText('Stickers').click();
  await page.getByRole('button', { name: 'Add ⭐' }).click();
  const at = await file(page, [0.5, 0.5]);
  expect(at[0][3]).toBeGreaterThan(0);
});
