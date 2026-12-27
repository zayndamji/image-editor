import { expect, open, picture, test, tool } from './helpers';

test('finds a tool in another tab and goes there', async ({ editor: page }) => {
  const find = page.getByLabel('Find a tool');
  await find.fill('ringtone');
  await expect(page.getByRole('heading', { name: 'In other tabs' })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: /^Ringtone/ }).click();
  await expect(page.getByRole('tab', { name: 'Audio' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Ringtone' })).toHaveAttribute('aria-current', 'true');
  await find.fill('merge pdf');
  await find.press('Enter');
  await expect(page.getByRole('tab', { name: 'PDF' })).toHaveAttribute('aria-selected', 'true');
  await find.fill('zzzz');
  await expect(page.getByText('No tool matches')).toBeVisible();
});

test('an empty tab offers common jobs, which choose the tool and ask for files', async ({ editor: page }) => {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Crop or resize' }).click()]);
  await picker.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: await picture(page, 300, 200, 'image/png') });
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Crop', exact: true })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByLabel('From left')).toBeVisible();
});

test('on a phone, all tools open in a list that can be searched', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png') });
  const all = page.getByRole('button', { name: /All tools$/ });
  await all.click();
  await expect(page.locator('.tools').getByRole('button', { name: 'Curves' })).toBeVisible();
  await page.getByLabel('Find a tool').fill('watermark');
  await page.locator('.tools').getByRole('button', { name: /^Text/ }).first().click();
  await expect(page.getByRole('button', { name: 'Add watermark' })).toBeVisible();
  await expect(page.locator('.tools')).toBeHidden();
  await tool(page, 'Looks');
  await expect(page.getByRole('button', { name: 'Sepia' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
