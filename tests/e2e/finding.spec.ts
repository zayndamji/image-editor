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
  await expect(page.locator('.tools').getByRole('button', { name: 'Crop', exact: true })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByLabel('From left')).toBeVisible();
});

test('on a phone, all tools open in a list that can be searched', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png') });
  await page.getByRole('button', { name: 'All tools' }).click();
  await expect(page.locator('.tools').getByRole('button', { name: 'Curves' })).toBeVisible();
  await page.getByLabel('Find a tool').fill('watermark');
  await page.locator('.tools').getByRole('button', { name: /^Text/ }).first().click();
  await expect(page.getByRole('button', { name: 'Add watermark' })).toBeVisible();
  await expect(page.getByLabel('Find a tool')).toBeHidden();
  await tool(page, 'Looks');
  await expect(page.getByRole('button', { name: 'Sepia' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('a group of tools returns to the tool it was left at', async ({ editor: page }) => {
  await tool(page, 'Resize');
  await tool(page, 'Looks');
  await page.locator('.rail').getByRole('button', { name: 'Crop & size' }).click();
  await expect(page.locator('.tools').getByRole('button', { name: 'Resize' })).toHaveAttribute('aria-current', 'true');
});

test('options set with nothing open are used on the next file, and undo takes them back', async ({ editor: page }) => {
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('width');
  await page.getByLabel('Pixels').fill('150');
  await page.getByLabel('Pixels').blur();
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an image', exact: true }).click()]);
  await picker.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: await picture(page, 300, 200, 'image/png') });
  await expect(page.locator('.document')).toContainText('150 × 100 px, edited');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.document')).toContainText('300 × 200 px');
});

for (const [tab, name] of [['Photos', 'Forest stream'], ['Video', 'Coast and forest'], ['Audio', 'Morning steps'], ['Text', 'Planets'], ['PDF', 'Coastal walk']]) test(`opens the ${tab} example`, async ({ editor: page }) => {
  await page.getByRole('tab', { name: tab }).click();
  await page.getByRole('button', { name }).click();
  await expect(page.getByRole('tab', { name: `${tab} 1` })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  await expect(page.locator('.document')).toBeVisible();
});

test('says so when a picture is damaged, and does not open it as text', async ({ editor: page }) => {
  await open(page, { name: 'broken.jpg', buffer: Buffer.from('not a picture') });
  await expect(page.getByRole('alert')).toContainText('broken.jpg is not a file this editor can open.');
  await expect(page.getByRole('tab', { name: 'Photos' })).toHaveAttribute('aria-selected', 'true');
});

test('closing a file moves the keyboard to the next one, then to the button that opens files', async ({ editor: page }) => {
  const buffer = await picture(page, 60, 40, 'image/png');
  await open(page, { name: 'one.png', buffer }, { name: 'two.png', buffer });
  await page.getByRole('button', { name: 'Close one.png' }).press('Enter');
  await expect(page.getByLabel('Open files').getByRole('button', { name: /^two/ })).toBeFocused();
  await page.getByRole('button', { name: 'Close two.png' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Choose files' })).toBeFocused();
});

test('on a phone with nothing open, the only button under the options opens a file', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await tool(page, 'Adjust color');
  await expect(page.getByRole('button', { name: 'Open an image' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeHidden();
});
