import { pdfTools } from '../../src/ui/catalog';
import { expect, picture, test, tool } from './helpers';
import { openPdfs, pages, pdfTab, savePdf, textPdf, words } from './pdf-helpers';

test('every PDF tool shows its controls with nothing open', async ({ editor: page }) => {
  await pdfTab(page);
  const options = page.locator('.options');
  for (const t of pdfTools) {
    await tool(page, t.name);
    await expect(options).not.toContainText('Options appear here');
    if (t.id !== 'forms') await expect(options.locator('input, select, textarea, button:not(.main), label.file').first(), t.name).toBeAttached();
    else await expect(options).toContainText('form');
  }
});

test('what is set with nothing open is used on the PDF that opens', async ({ editor: page }) => {
  await pdfTab(page);
  await tool(page, 'Watermark');
  await page.getByLabel('Watermark text').fill('EARLY');
  await expect(page.getByRole('button', { name: 'Add watermark' })).toBeDisabled();
  await tool(page, 'Page numbers');
  await page.getByLabel('Style').selectOption('page-n');
  await tool(page, 'Join, split and arrange');
  await page.getByLabel('File name').fill('mine.pdf');
  await tool(page, 'Redact and remove hidden data');
  await page.getByLabel('Scripts and actions').check();
  await openPdfs(page, { name: 'a.pdf', buffer: await textPdf('alpha') });
  await expect(page.getByLabel('Scripts and actions')).toBeChecked();
  await tool(page, 'Watermark');
  await expect(page.getByLabel('Watermark text')).toHaveValue('EARLY');
  await tool(page, 'Page numbers');
  await expect(page.getByLabel('Style')).toHaveValue('page-n');
  await tool(page, 'Watermark');
  await page.getByRole('button', { name: 'Add watermark' }).click();
  const saved = await savePdf(page);
  expect(saved.name).toBe('mine.pdf');
  expect(await words(saved.bytes)).toEqual(['alphaEARLY']);
});

test('page numbers and a watermark show on the page while being set, before Add', async ({ editor: page }) => {
  await openPdfs(page, { name: 'ab.pdf', buffer: await textPdf('alpha', 'bravo') });
  const sheet = page.getByRole('group', { name: 'Added to page 1' }), undo = page.getByRole('button', { name: 'Undo', exact: true });
  await tool(page, 'Page numbers');
  await page.getByLabel('Style').selectOption('page-n-of');
  await expect(sheet).toContainText('Page 1 of 2');
  await expect(undo).toBeDisabled();
  await tool(page, 'Watermark');
  await expect(sheet).not.toContainText('Page 1 of 2');
  await page.getByLabel('Watermark text').fill('PREVIEW');
  await expect(sheet).toContainText('PREVIEW');
  await expect(page.locator('.options')).toContainText('not added yet');
  await page.getByRole('button', { name: 'Add watermark' }).click();
  await expect(page.locator('.options')).not.toContainText('not added yet');
  await page.getByRole('button', { name: 'Remove watermark' }).click();
  await expect(sheet).not.toContainText('PREVIEW');
  await page.getByLabel('Watermark text').fill('AGAIN');
  await expect(sheet).toContainText('AGAIN');
});
