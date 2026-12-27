import type { Page } from '@playwright/test';
import { apply, expect, open, picture, test, tool } from './helpers';

async function start(page: Page) {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Looks');
  await expect(page.getByRole('button', { name: 'See original' })).toHaveCount(0); // nothing to compare yet
  await page.getByRole('button', { name: 'Invert', exact: true }).click();
}
/** The color of the original as it is laid over the preview, a quarter from the left. */
const shown = (page: Page) => page.getByLabel('Original picture').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(c.width / 4, c.height / 2, 1, 1).data]);

test('shows the original while a button or a key is held', async ({ editor: page }) => {
  await start(page);
  const button = page.getByRole('button', { name: 'See original' }), original = page.getByLabel('Original picture');
  await button.hover();
  await page.mouse.down();
  await expect(original).toBeVisible();
  await expect.poll(async () => (await shown(page))[0]).toBeGreaterThan(190);
  await page.mouse.up();
  await expect(original).toHaveCount(0);
  await page.keyboard.down('b');
  await expect(original).toBeVisible();
  await page.keyboard.up('b');
  await expect(original).toHaveCount(0);
  await button.focus();
  await page.keyboard.down('Space');
  await expect(original).toBeVisible();
  await page.keyboard.up('Space');
  await expect(original).toHaveCount(0);
});

test('splits the view into before and after, in any tool, after applying too', async ({ editor: page }) => {
  await start(page);
  await apply(page);
  await page.getByRole('button', { name: 'Split view' }).click();
  await expect(page.getByLabel('Original picture')).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Before and after position' })).toBeVisible();
  await tool(page, 'Adjust color'); // each tool starts with the plain view
  await expect(page.getByLabel('Original picture')).toHaveCount(0);
  await page.getByRole('button', { name: 'Split view' }).click();
  await expect(page.getByLabel('Original picture')).toBeVisible();
});
