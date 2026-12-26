import { expect, open, save, test, tool } from './helpers';

const mac = process.platform === 'darwin', key = mac ? 'Meta' : 'Control';

test('writes a new text, undoes by keyboard, names and saves it', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'New text' }).click();
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await box.click();
  await page.keyboard.type('hello world');
  await expect(page.getByText('2 words')).toBeVisible();
  await tool(page, 'Change case');
  await page.getByRole('button', { name: 'UPPER CASE' }).click();
  await expect(box).toHaveValue('HELLO WORLD');
  await box.click();
  await page.keyboard.press(`${key}+z`);
  await expect(box).toHaveValue('hello world');
  await page.keyboard.press(`${key}+Shift+z`);
  await expect(box).toHaveValue('HELLO WORLD');
  await tool(page, 'Name and format');
  await page.getByLabel('File name').fill('note.md');
  const { name, bytes } = await save(page);
  expect([name, bytes.toString()]).toEqual(['note.md', 'HELLO WORLD']);
  await expect(page.getByText('Nothing to save yet.')).toBeVisible();
});

test('opens text in its own tab, and finds and replaces', async ({ editor: page }) => {
  await open(page, { name: 'list.csv', buffer: Buffer.from('cat,1\r\ndog,2\r\nCat,3\r\n') });
  await expect(page.getByRole('tab', { name: 'Text 1' })).toHaveAttribute('aria-selected', 'true');
  const box = page.getByRole('textbox', { name: /^Text of/ }), query = page.getByLabel('Find', { exact: true });
  await query.fill('cat');
  await expect(page.getByRole('status')).toHaveText('2 found');
  await query.press('Enter');
  await expect(page.getByRole('status')).toHaveText('1 of 2');
  await query.press('Enter');
  await expect(page.getByRole('status')).toHaveText('2 of 2');
  await expect(query).toBeFocused(); // so Enter never lands in the text
  await page.getByLabel('Replace with').fill('fox');
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(box).toHaveValue('cat,1\ndog,2\nfox,3\n');
  await page.getByRole('button', { name: 'Replace all' }).click();
  await expect(page.getByRole('status')).toHaveText('Replaced 1.');
  expect((await save(page)).bytes.toString()).toBe('fox,1\r\ndog,2\r\nfox,3\r\n');
});

test('cleans up only the selected lines', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('c\nb\na\nz\ny') });
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await box.focus();
  await page.keyboard.press(mac ? 'Meta+ArrowUp' : 'Control+Home');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  await tool(page, 'Clean up lines');
  await page.getByRole('button', { name: 'Sort A to Z' }).click();
  await expect(box).toHaveValue('a\nb\nc\nz\ny');
});

test('puts mixed files in the right tabs, and keeps each tab as it was', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('one') });
  await page.getByRole('textbox', { name: /^Text of/ }).fill('two');
  await page.getByRole('tab', { name: 'Audio' }).click();
  await expect(page.getByRole('heading', { name: 'Open a sound to start' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveValue('two');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveValue('one');
});

test('fits a phone with a text open', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await open(page, { name: 'a.txt', buffer: Buffer.from('one') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  expect((await page.getByRole('textbox', { name: /^Text of/ }).boundingBox())!.height).toBeGreaterThan(80);
});
