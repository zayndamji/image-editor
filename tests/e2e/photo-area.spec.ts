import type { Page } from '@playwright/test';
import { apply, drag, expect, look, open, picture, save, test, tool } from './helpers';

async function start(page: Page) {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 300, 'image/png') });
  await tool(page, 'Select an area');
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
}
/** Turns the colors over, which is easy to tell in the red left half. */
async function invertColors(page: Page) {
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Invert', exact: true }).click();
  await apply(page);
}
const red = (p: number[]) => p[0] > 180 && p[1] < 40;
const cyan = (p: number[]) => p[0] < 70 && p[1] > 215;

test('limits a look to a box drawn on the image', async ({ editor: page }) => {
  await start(page);
  await drag(page, [0.1, 0.1], [0.4, 0.4]);
  await apply(page);
  await invertColors(page);
  const { at } = await look(page, (await save(page)).bytes, [0.25, 0.25], [0.25, 0.75]);
  expect([cyan(at[0]), red(at[1])]).toEqual([true, true]);
});

test('limits color and blur, and the whole image comes back without the area', async ({ editor: page }) => {
  await start(page);
  await drag(page, [0, 0], [0.4, 0.4]);
  await apply(page);
  await tool(page, 'Adjust color');
  await expect(page.getByText('Only the selected area changes.')).toBeVisible();
  await page.getByLabel('Brightness value').fill('-100');
  await page.getByLabel('Brightness value').blur();
  await apply(page);
  let { at } = await look(page, (await save(page)).bytes, [0.2, 0.2], [0.2, 0.8]);
  expect(at[0][0]).toBeLessThan(170);
  expect(red(at[1])).toBe(true);
  await page.getByRole('button', { name: 'Use the whole image' }).click();
  await apply(page);
  ({ at } = await look(page, (await save(page)).bytes, [0.2, 0.2], [0.2, 0.8]));
  expect(at[1][0]).toBeLessThan(170);
});

test('selects a similar color by clicking it, and everything else when inverted', async ({ editor: page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Similar color' }).click();
  await drag(page, [0.2, 0.5]);
  await apply(page);
  await invertColors(page);
  let { at } = await look(page, (await save(page)).bytes, [0.25, 0.5], [0.75, 0.5]);
  expect(cyan(at[0])).toBe(true);
  const right = at[1];
  await tool(page, 'Select an area');
  await page.getByLabel('Select everything else').check();
  await apply(page);
  ({ at } = await look(page, (await save(page)).bytes, [0.25, 0.5], [0.75, 0.5]));
  expect(red(at[0])).toBe(true);
  expect(Math.abs(at[1][0] - (255 - right[0]))).toBeLessThan(6);
});

test('makes and moves an oval with the keyboard, with a soft edge', async ({ editor: page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Oval', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Start in the middle' }).press('Enter');
  for (const [name, value] of [['Left', '0'], ['Top', '0'], ['Width', '50'], ['Height', '100'], ['Soft edge', '20']]) {
    await page.getByLabel(`${name} value`).fill(value);
    await page.getByLabel(`${name} value`).press('Tab');
  }
  await apply(page);
  await invertColors(page);
  const { at } = await look(page, (await save(page)).bytes, [0.25, 0.5], [0.02, 0.03], [0.48, 0.5]);
  expect([cyan(at[0]), red(at[1])]).toEqual([true, true]);
  expect(at[2][0]).toBeGreaterThan(20);
});

test('draws a freehand area with a finger on a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await start(page);
  await page.getByRole('button', { name: 'Freehand' }).click();
  await drag(page, [0.05, 0.05], [0.45, 0.05], [0.45, 0.45], [0.05, 0.45]);
  await apply(page);
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Invert', exact: true }).click();
  await apply(page);
  const { at } = await look(page, (await save(page)).bytes, [0.25, 0.25], [0.25, 0.75]);
  expect([cyan(at[0]), red(at[1])]).toEqual([true, true]);
});
