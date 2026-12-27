import type { Page } from '@playwright/test';
import { apply, expect, open, save, test, tool } from './helpers';
import { fixture, hear, watch } from './video-helpers';

/** Two clips of one color each, from phone.mov: 1 second of red covered in blue, and 1 of green. */
async function twoClips(page: Page) {
  const file = await fixture('phone.mov');
  await open(page, { ...file, name: 'one.mov' }, { ...file, name: 'two.mov' });
  await expect(page.getByRole('button', { name: /^two\.mov/ })).toBeVisible();
  for (const [name, color] of [['one', '#0000ff'], ['two', '#00ff00']]) {
    await page.getByRole('button', { name: new RegExp(`^${name}\\.mov`) }).click();
    await tool(page, 'Hide an area');
    const r = (await page.locator('.image').boundingBox())!;
    await page.mouse.move(r.x + 1, r.y + 1);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width - 1, r.y + r.height - 1, { steps: 3 });
    await page.mouse.up();
    await page.getByLabel('Color', { exact: true }).fill(color);
    await apply(page);
    await tool(page, 'Trim');
    await page.getByLabel('End', { exact: true }).first().fill('2');
    await page.getByLabel('End', { exact: true }).first().blur();
    await apply(page);
  }
  await tool(page, 'Join clips');
}
const join = async (page: Page) => {
  await page.getByRole('button', { name: 'Join 2 clips' }).click();
  await expect(page.getByRole('button', { name: /^joined/ })).toBeVisible({ timeout: 25_000 });
  return (await save(page)).bytes;
};
const at = async (page: Page, bytes: Buffer, t: number) => (await watch(page, bytes, t, [0.5, 0.5])).at[0];

test('blends one clip into the next, in picture and sound', async ({ editor: page }) => {
  await twoClips(page);
  await page.getByLabel('Between clips').selectOption('cross');
  await page.getByLabel('Fade length value').fill('1');
  await page.getByLabel('Fade length value').blur();
  await expect(page.getByText('0:03.0 in total')).toBeVisible();
  const bytes = await join(page), middle = await at(page, bytes, 1.5), first = await at(page, bytes, 0.8), last = await at(page, bytes, 2.2);
  expect(Math.abs((await watch(page, bytes)).duration - 3)).toBeLessThan(0.1);
  expect(first[2]).toBeGreaterThan(200); expect(first[1]).toBeLessThan(60);
  expect(last[1]).toBeGreaterThan(200); expect(last[2]).toBeLessThan(60);
  for (const c of [middle[1], middle[2]]) { expect(c).toBeGreaterThan(70); expect(c).toBeLessThan(190); }
  const sound = await hear(page, bytes);
  expect(Math.abs(sound.seconds - 3)).toBeLessThan(0.1);
  expect(sound.level).toBeGreaterThan(0.05);
});

test('fades through black', async ({ editor: page }) => {
  await twoClips(page);
  await page.getByLabel('Between clips').selectOption('black');
  await page.getByLabel('Fade length value').fill('1');
  await page.getByLabel('Fade length value').blur();
  const bytes = await join(page);
  expect(Math.abs((await watch(page, bytes)).duration - 4)).toBeLessThan(0.1);
  expect(Math.max(...(await at(page, bytes, 1.98)).slice(0, 3))).toBeLessThan(60);
  expect((await at(page, bytes, 0.1))[2]).toBeGreaterThan(200); // the very start doesn't fade
  expect((await at(page, bytes, 1.3))[2]).toBeGreaterThan(200);
  expect((await at(page, bytes, 3.8))[1]).toBeGreaterThan(200);
});
