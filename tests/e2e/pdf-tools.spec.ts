import { PDFDocument } from '@cantoo/pdf-lib';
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

test('Save waits for a change, and the picture list has no PDF bar over it', async ({ editor: page }) => {
  await openPdfs(page, { name: 'ab.pdf', buffer: await textPdf('alpha', 'bravo') });
  const button = page.locator('.document').getByRole('button', { name: 'Save', exact: true });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('title', 'Nothing to save yet.');
  await pages(page).first().click();
  await page.getByRole('button', { name: 'Rotate right' }).click();
  await expect(button).toBeEnabled();
  await savePdf(page);
  await expect(button).toBeDisabled();
  await tool(page, 'Images to PDF');
  await expect(page.locator('.document')).toHaveCount(0);
});

test('compressing says the new size straight away', async ({ editor: page }) => {
  await openPdfs(page, { name: 'ab.pdf', buffer: await textPdf('alpha') });
  await tool(page, 'Compress');
  await page.getByRole('button', { name: 'Compress pictures' }).click();
  await expect(page.locator('.options').getByRole('status')).toContainText('was ');
});

test('two PDFs of pictures with no words are compared by how they look', async ({ editor: page }) => {
  const scan = async (w: number) => {
    const doc = await PDFDocument.create(), sheet = doc.addPage([300, 400]);
    sheet.drawImage(await doc.embedPng(await picture(page, w, 200, 'image/png')), { x: 0, y: 100, width: 300, height: 200 });
    return Buffer.from(await doc.save());
  };
  await openPdfs(page, { name: 'one.pdf', buffer: await scan(300) }, { name: 'two.pdf', buffer: await scan(120) });
  await tool(page, 'Compare two PDFs');
  await expect(page.getByText('1 of 1 page looks different.')).toBeVisible();
  await expect(page.locator('.options')).toContainText('no words');
  await expect(page.getByText(/texts are the same/)).toHaveCount(0);
});

test('two PDFs with the same words say words, and that the pages differ', async ({ editor: page }) => {
  const boxed = await PDFDocument.load(await textPdf('same'));
  boxed.getPage(0).drawRectangle({ x: 40, y: 40, width: 100, height: 100 });
  await openPdfs(page, { name: 'one.pdf', buffer: await textPdf('same') }, { name: 'two.pdf', buffer: Buffer.from(await boxed.save()) });
  await tool(page, 'Compare two PDFs');
  await expect(page.getByRole('region', { name: 'Comparison' }).getByRole('status')).toHaveText('The words are the same.');
  await expect(page.locator('.options')).toContainText('but 1 page looks different');
});

test('a placed text can be selected, edited on the page or in the panel, and let go', async ({ editor: page }) => {
  await openPdfs(page, { name: 'a.pdf', buffer: await textPdf('alpha') });
  await tool(page, 'Text, draw and sign');
  await page.getByLabel('Words to add').fill('first');
  const sheet = page.getByRole('group', { name: 'Added to page 1' }), marks = sheet.locator('g[data-mark]'), panel = page.getByLabel('Text on the page');
  await sheet.click({ position: { x: 60, y: 200 } });
  await expect(sheet.locator('g.picked')).toHaveCount(1);
  await expect(panel).toHaveValue('first');
  await page.keyboard.press('Escape');
  await expect(sheet.locator('g.picked')).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  await marks.click();
  await panel.fill('second');
  await expect(marks).toHaveText('second');
  await marks.dblclick();
  const inPlace = page.getByLabel('Edit the text');
  await expect(inPlace).toBeFocused();
  await inPlace.fill('third');
  await page.keyboard.press('Escape');
  await expect(inPlace).toHaveCount(0);
  await expect(marks).toHaveText('third');
  // A click elsewhere lets go and adds nothing.
  await sheet.click({ position: { x: 200, y: 60 } });
  await expect(sheet.locator('g.picked')).toHaveCount(0);
  await expect(marks).toHaveCount(1);
  await marks.click();
  await page.locator('.sheet').locator('..').click({ position: { x: 3, y: 3 } });
  await expect(sheet.locator('g.picked')).toHaveCount(0);
  const saved = await savePdf(page);
  expect((await words(saved.bytes))[0]).toBe('alphathird');
});

test('pages can be seen to be selectable, all chosen by keyboard, and let go beside them', async ({ editor: page }) => {
  await openPdfs(page, { name: 'abc.pdf', buffer: await textPdf('alpha', 'bravo', 'charlie') });
  const options = page.locator('.options'), chosen = page.locator('[role=option][aria-selected=true]');
  await expect(options).toContainText('Select pages to rotate, move, delete or save them.');
  await expect(options.getByRole('button', { name: 'Rotate left' })).toHaveCount(0);
  const mark = pages(page).first().locator('.pick');
  await expect(mark).toHaveCSS('opacity', '0');
  await pages(page).first().hover();
  await expect(mark).toHaveCSS('opacity', '1');
  // The mark adds to what is selected, without a modifier key.
  await mark.click();
  await pages(page).nth(2).locator('.pick').click();
  await expect(chosen).toHaveCount(2);
  await expect(options.getByRole('button', { name: 'Rotate left' })).toBeEnabled();
  await page.getByRole('listbox', { name: 'Pages' }).locator('..').click({ position: { x: 5, y: 500 } });
  await expect(chosen).toHaveCount(0);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
  await expect(chosen).toHaveCount(3);
});
