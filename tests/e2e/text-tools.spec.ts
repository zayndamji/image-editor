import { textTools } from '../../src/ui/catalog';
import { expect, open, test, tool } from './helpers';

test('every text tool shows its controls with nothing open', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'Text' }).click();
  const options = page.locator('.options');
  for (const t of textTools) {
    await tool(page, t.name);
    await expect(options).not.toContainText('Options appear here');
    await expect(options.locator('input, select, textarea, button:not(.main), dl').first(), t.name).toBeVisible();
  }
});

test('what is set with nothing open is used on the text that opens', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'Text' }).click();
  await tool(page, 'Find and replace');
  await page.getByLabel('Find', { exact: true }).fill('cat');
  await expect(page.getByRole('button', { name: 'Replace all' })).toBeDisabled();
  await tool(page, 'Clean up lines');
  await expect(page.getByRole('button', { name: 'Sort A to Z' })).toBeDisabled();
  await page.getByLabel('Before each line').fill('- ');
  await tool(page, 'Compare');
  await page.getByLabel('Pasted text').fill('cat\nox');
  await open(page, { name: 'a.txt', buffer: Buffer.from('cat\ndog') });
  await expect(page.getByRole('region', { name: 'Comparison' })).toContainText('1 line removed, 1 added');
  await tool(page, 'Clean up lines');
  await expect(page.getByLabel('Before each line')).toHaveValue('- ');
  await tool(page, 'Find and replace');
  await expect(page.locator('#options').getByRole('status')).toHaveText('1 found');
});

test('a new text can be started from a tool, with its chosen name', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'Text' }).click();
  await tool(page, 'Name and format');
  await page.getByLabel('File name').fill('list.md');
  await page.locator('.options').getByRole('button', { name: 'New text' }).click();
  await expect(page.getByRole('textbox', { name: 'Text of list.md' })).toBeVisible();
});

test('find marks every match in the text, and the one that is selected', async ({ editor: page }) => {
  const rows = Array.from({ length: 300 }, (_, i) => (i === 200 || i === 250 ? 'a cat here' : `line ${i}`));
  await open(page, { name: 'a.txt', buffer: Buffer.from(rows.join('\n')) });
  await tool(page, 'Find and replace');
  const marks = page.locator('.editor mark');
  await page.getByLabel('Find', { exact: true }).fill('cat');
  await expect(marks).toHaveText(['cat', 'cat']);
  await expect(marks.first()).toBeInViewport();
  await expect(page.locator('.editor mark.on')).toHaveCount(0);
  await page.getByLabel('Find', { exact: true }).press('Enter');
  await expect(page.locator('.editor mark.on')).toHaveCount(1);
  // The mark lies where the typed word is.
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await expect.poll(() => box.evaluate((t) => t.scrollTop)).toBeGreaterThan(1000);
  await expect(marks.first()).toBeInViewport();
  await tool(page, 'Change case');
  await expect(marks).toHaveCount(0);
});

test('says when nothing changed, and asks about a text with no name by a name', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('a\nb') });
  await tool(page, 'Clean up lines');
  await page.getByRole('button', { name: 'Sort A to Z' }).click();
  await expect(page.locator('#options').getByRole('status')).toHaveText('Nothing to change.');
  await page.getByRole('button', { name: 'Sort Z to A' }).click();
  await expect(page.locator('#options').getByRole('status')).toHaveCount(0);
  await tool(page, 'Name and format');
  await page.getByLabel('File name').fill('');
  let asked = '';
  page.removeAllListeners('dialog');
  page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
  await page.getByRole('button', { name: 'Close untitled.txt' }).click();
  expect(asked).toBe('Close untitled.txt without saving?');
});

test('does not guess CSV for text it cannot tell the kind of', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('Hello, world.\nBye') });
  await tool(page, 'Check and format');
  await expect(page.getByRole('button', { name: 'Check', exact: true })).toBeDisabled();
  await page.getByLabel('Kind of text').selectOption('json');
  await expect(page.getByRole('button', { name: 'Check', exact: true })).toBeEnabled();
});
