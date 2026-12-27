import { PDFDocument } from '@cantoo/pdf-lib';
import { unzipSync } from 'fflate';
import { holds } from '../unit/pdf-text';
import { expect, look, picture, test, tool } from './helpers';
import { download, images, openPdfs, pages, pdfTab, savePdf, sizes, textPdf, words } from './pdf-helpers';

test('pictures become a PDF in the order chosen, a JPG as it is', async ({ editor: page }) => {
  await pdfTab(page);
  await tool(page, 'Images to PDF');
  const tall = await picture(page, 200, 300), wide = await picture(page, 300, 200);
  await openPdfs(page, { name: 'tall.jpg', buffer: tall }, { name: 'wide.jpg', buffer: wide });
  await expect(page.getByRole('list', { name: /Pictures/ }).getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Move wide.jpg earlier' }).press('Enter');
  await page.getByLabel('Page size').selectOption('a4');
  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(pages(page)).toHaveCount(2);
  const made = await savePdf(page);
  expect(await sizes(made.bytes)).toEqual([[842, 595], [595, 842]]);
  const inside = await images(made.bytes);
  expect(inside.map((s) => s.contents.length)).toEqual([wide.length, tall.length]);
});

test('a PDF dropped on another tab opens in the PDF tab, and a damaged one says so', async ({ editor: page }) => {
  await openPdfs(page, { name: 'two.pdf', buffer: await textPdf('one', 'two') });
  await expect(page.getByRole('tab', { name: 'PDF 1' })).toHaveAttribute('aria-selected', 'true');
  await expect(pages(page)).toHaveCount(2);
  // The thumbnail is drawn.
  await expect.poll(() => pages(page).first().locator('canvas').evaluate((c: HTMLCanvasElement) => c.width > 0 && c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 0 && v < 128))).toBe(true);
  await openPdfs(page, { name: 'broken.pdf', buffer: Buffer.from('%PDF-1.7\nnothing here') });
  await expect(page.getByRole('alert')).toContainText('broken.pdf: This PDF is damaged');
});

test('pages become pictures, one or all in a zip', async ({ editor: page }) => {
  await openPdfs(page, { name: 'two.pdf', buffer: await textPdf('one', 'two') });
  await expect(pages(page)).toHaveCount(2);
  await tool(page, 'Pages to images');
  await page.getByLabel('Resolution').selectOption('150');
  await page.getByRole('radio', { name: 'One page' }).check();
  await page.getByLabel('Page number').fill('2');
  const one = await download(page, 'Save picture');
  expect(one.name).toBe('two-page-2.png');
  expect(await look(page, one.bytes)).toMatchObject({ w: Math.round(310 * 150 / 72), h: Math.round(400 * 150 / 72) });
  await page.getByRole('radio', { name: 'All pages' }).check();
  await page.getByLabel('Picture format').selectOption('jpeg');
  const zip = await download(page, 'Save all as zip');
  expect(zip.name).toBe('two-pages.zip');
  expect(Object.keys(unzipSync(new Uint8Array(zip.bytes)))).toEqual(['two-page-1.jpg', 'two-page-2.jpg']);
});

test('pages are reordered, rotated, deleted and joined, by mouse and keyboard, and undone', async ({ editor: page }) => {
  await openPdfs(page, { name: 'abc.pdf', buffer: await textPdf('alpha', 'bravo', 'charlie') });
  await expect(pages(page)).toHaveCount(3);
  await pages(page).nth(0).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Alt+ArrowLeft'); // bravo goes first
  await expect(pages(page).nth(0)).toBeFocused();
  await page.keyboard.press('r');
  await pages(page).nth(2).click();
  await page.keyboard.press('Delete'); // charlie goes
  await expect(pages(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pages(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.locator('.options input[type=file]').setInputFiles({ name: 'd.pdf', mimeType: 'application/pdf', buffer: await textPdf('delta') });
  await expect(pages(page)).toHaveCount(3);
  await pages(page).nth(2).dragTo(pages(page).nth(0));
  const saved = await savePdf(page);
  expect(await words(saved.bytes)).toEqual(['delta', 'bravo', 'alpha']);
  expect((await PDFDocument.load(saved.bytes)).getPage(1).getRotation().angle).toBe(90);
});

test('a PDF is split into several, and chosen pages are saved on their own', async ({ editor: page }) => {
  await openPdfs(page, { name: 'abc.pdf', buffer: await textPdf('alpha', 'bravo', 'charlie') });
  await page.getByRole('radio', { name: 'By page numbers' }).check();
  await page.getByLabel('Pages for each file').fill('1-2, 3');
  const zip = unzipSync(new Uint8Array((await download(page, 'Save 2 files as zip')).bytes));
  expect(Object.keys(zip)).toEqual(['abc-part-1.pdf', 'abc-part-2.pdf']);
  expect(await words(Buffer.from(zip['abc-part-2.pdf']))).toEqual(['charlie']);
  await pages(page).nth(1).click();
  expect(await words((await download(page, 'Save selected pages')).bytes)).toEqual(['bravo']);
});

test('a long document draws only the pages in view', async ({ editor: page }) => {
  await openPdfs(page, { name: 'long.pdf', buffer: await textPdf(...Array.from({ length: 300 }, (_, i) => `page ${i}`)) });
  await expect(pages(page).first()).toBeVisible();
  expect(await pages(page).count()).toBeLessThan(60);
  await pages(page).first().focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('option', { name: 'Page 300', exact: true })).toBeFocused();
});

test('page numbers, a watermark, text, a drawing and a signature are added, and undone', async ({ editor: page }) => {
  await openPdfs(page, { name: 'ab.pdf', buffer: await textPdf('alpha', 'bravo') });
  await tool(page, 'Page numbers');
  await page.getByLabel('Style').selectOption('page-n-of');
  await page.getByRole('button', { name: 'Add page numbers' }).click();
  await tool(page, 'Watermark');
  await page.getByLabel('Watermark text').fill('SECRETDRAFT');
  await page.getByRole('button', { name: 'Add watermark' }).click();
  await tool(page, 'Text, draw and sign');
  await page.getByLabel('Words to add').fill('Signed here');
  const sheet = page.getByRole('group', { name: 'Added to page 1' });
  await sheet.click({ position: { x: 60, y: 200 } });
  const note = sheet.getByRole('button', { name: /^Text: Signed here/ });
  const before = (await note.boundingBox())!;
  await note.focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await note.boundingBox())!.y).toBeGreaterThan(before.y);
  await page.getByRole('radio', { name: /^Drawing/ }).check();
  const area = (await sheet.boundingBox())!;
  await page.mouse.move(area.x + 80, area.y + 300);
  await page.mouse.down();
  await page.mouse.move(area.x + 160, area.y + 320, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('radio', { name: /^Signature or/ }).check();
  await page.locator('.options input[type=file]').setInputFiles({ name: 'sig.png', mimeType: 'image/png', buffer: await picture(page, 200, 60, 'image/png') });
  await page.getByRole('button', { name: 'Put in the middle of the page' }).click();
  await expect(page.getByRole('list', { name: 'On this page' }).getByRole('listitem')).toHaveCount(3);
  let saved = await savePdf(page);
  const [first, second] = await words(saved.bytes);
  for (const word of ['alpha', 'Signed here', 'SECRETDRAFT', 'Page 1 of 2']) expect(first).toContain(word);
  expect(second).toContain('Page 2 of 2');
  expect(await images(saved.bytes)).not.toHaveLength(0);
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('compressing shrinks the pictures inside', async ({ editor: page }) => {
  await pdfTab(page);
  await tool(page, 'Images to PDF');
  await openPdfs(page, { name: 'big.png', buffer: await picture(page, 2600, 1800, 'image/png') });
  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(pages(page)).toHaveCount(1);
  const before = (await savePdf(page)).bytes;
  await tool(page, 'Compress');
  await page.getByRole('radio', { name: /^Strong/ }).check();
  await page.getByRole('button', { name: 'Compress pictures' }).click();
  await page.getByRole('button', { name: 'Check the new size' }).click();
  await expect(page.locator('.options').getByRole('status')).toContainText('smaller');
  const after = (await savePdf(page)).bytes;
  expect(after.length).toBeLessThan(before.length / 3);
  expect((await images(after))[0].dict.toString()).toContain('/Width 1000');
});

test('a redacted page keeps nothing of what was under the box', async ({ editor: page }) => {
  await openPdfs(page, { name: 'secret.pdf', buffer: await textPdf('HIDEME', 'keepme') });
  await tool(page, 'Redact and remove hidden data');
  const sheet = page.getByRole('group', { name: 'Added to page 1' });
  const area = (await sheet.boundingBox())!, k = area.height / 400;
  await page.mouse.move(area.x + 20 * k, area.y + 30 * k);
  await page.mouse.down();
  await page.mouse.move(area.x + 200 * k, area.y + 80 * k, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('status')).toContainText('1 page becomes a picture');
  const saved = await savePdf(page);
  expect(await words(saved.bytes)).toEqual(['', 'keepme']);
  expect(await holds(saved.bytes, 'HIDEME')).toBe(false);
  expect(await holds(saved.bytes, 'keepme')).toBe(true);
  // The box is black in the picture that replaced the page.
  await tool(page, 'Pages to images');
  await page.getByRole('radio', { name: 'One page' }).check();
  await page.getByLabel('Resolution').selectOption('72');
  const shot = await download(page, 'Save picture');
  expect((await look(page, shot.bytes, [100 / 300, 55 / 400], [0.5, 0.8])).at.map((p) => p[0])).toEqual([0, 255]);
});

test('a form is filled in, shown, saved and can be changed again', async ({ editor: page }) => {
  const doc = await PDFDocument.create(), sheet = doc.addPage([300, 400]), f = doc.getForm();
  f.createTextField('Full name').addToPage(sheet, { x: 20, y: 340, width: 250, height: 30 });
  f.createCheckBox('Agree').addToPage(sheet, { x: 20, y: 290, width: 20, height: 20 });
  const size = f.createRadioGroup('Size');
  size.addOptionToPage('Small', sheet, { x: 20, y: 250, width: 20, height: 20 });
  size.addOptionToPage('Large', sheet, { x: 60, y: 250, width: 20, height: 20 });
  await openPdfs(page, { name: 'form.pdf', buffer: Buffer.from(await doc.save()) });
  await tool(page, 'Fill in a form');
  const dark = () => page.locator('.sheet canvas').evaluate((c: HTMLCanvasElement) => {
    // Dark pixels inside the name box.
    const k = c.width / 300, data = c.getContext('2d')!.getImageData(22 * k, 32 * k, 200 * k, 26 * k).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 200) n++;
    return n;
  });
  await expect(page.getByLabel('Full name')).toBeVisible();
  expect(await dark()).toBe(0);
  await page.getByLabel('Full name').fill('Ada Lovelace');
  await page.getByLabel('Full name').blur();
  await expect.poll(dark).toBeGreaterThan(20);
  await page.getByLabel('Agree').check();
  await page.getByRole('radio', { name: 'Large' }).check();
  const saved = await savePdf(page);
  const made = (await PDFDocument.load(saved.bytes)).getForm();
  expect(made.getTextField('Full name').getText()).toBe('Ada Lovelace');
  expect(made.getCheckBox('Agree').isChecked()).toBe(true);
  expect(made.getRadioGroup('Size').getSelected()).toBe('Large');
});

test('text is copied out, without what has been redacted', async ({ editor: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openPdfs(page, { name: 'words.pdf', buffer: await textPdf('first words', 'second words') });
  await tool(page, 'Copy text out');
  await page.getByRole('button', { name: 'All pages' }).click();
  await expect(page.getByLabel('All pages', { exact: true })).toHaveValue('first words\n\nsecond words');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('first words\n\nsecond words');
  await tool(page, 'Redact and remove hidden data');
  await page.getByRole('button', { name: 'Add a box in the middle' }).click();
  await tool(page, 'Copy text out');
  await page.getByRole('button', { name: 'All pages' }).click();
  await expect(page.getByLabel('All pages', { exact: true })).toHaveValue('second words');
  await page.getByRole('button', { name: 'Open in the Text tab' }).click();
  await expect(page.getByRole('textbox', { name: 'Text of words.txt' })).toHaveValue('second words');
});

test('a password is added, asked for, and removed', async ({ editor: page }) => {
  await openPdfs(page, { name: 'plain.pdf', buffer: await textPdf('alpha') });
  await tool(page, 'Password');
  await page.getByLabel('New password').fill('open sesame');
  await page.getByLabel('The same again').fill('open sesame');
  await page.getByRole('button', { name: 'Add a password' }).click();
  const locked = await savePdf(page);
  await expect(words(locked.bytes)).rejects.toThrow(/password/i);
  expect(await words(locked.bytes, 'open sesame')).toEqual(['alpha']);

  await openPdfs(page, { name: 'locked.pdf', buffer: locked.bytes });
  await expect(page.getByRole('heading', { name: 'locked.pdf is locked' })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not right');
  await page.getByLabel('Password', { exact: true }).fill('open sesame');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close locked.pdf' })).toBeVisible();
  // Pictures of a locked file can still be made.
  await tool(page, 'Pages to images');
  expect((await download(page, 'Save picture')).name).toBe('locked-page-1.png');
  await tool(page, 'Password');
  await page.getByRole('button', { name: 'Remove the password' }).click();
  expect(await words((await savePdf(page)).bytes)).toEqual(['alpha']);
});

test('PDFs open and save with no connection, once the site has been visited', async ({ editor: page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  // The words are in a font the file does not carry, so it comes from the offline copy.
  await openPdfs(page, { name: 'a.pdf', buffer: await textPdf('alpha') });
  await expect(pages(page)).toHaveCount(1);
  await tool(page, 'Watermark');
  await page.getByLabel('Watermark text').fill('DRAFT');
  await page.getByRole('button', { name: 'Add watermark' }).click();
  expect(await words((await savePdf(page)).bytes)).toEqual(['alphaDRAFT']);
  await context.setOffline(false);
});

test('stops saving pages as pictures, and saves nothing', async ({ editor: page }) => {
  await pdfTab(page);
  await openPdfs(page, { name: 'long.pdf', buffer: await textPdf(...Array.from({ length: 150 }, (_, i) => `page ${i}`)) });
  await tool(page, 'Pages to images');
  let saved = 0;
  page.on('download', () => saved++);
  await page.getByRole('button', { name: 'Save all as zip' }).click();
  await expect(page.getByText(/^Page \d+ of 150$/).first()).toBeVisible();
  await page.locator('.document').getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Save all as zip' })).toBeEnabled();
  await expect(page.locator('.document').getByRole('button', { name: 'Stop' })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(saved).toBe(0);
});

test('compares two PDFs by words and by look', async ({ editor: page }) => {
  await openPdfs(page, { name: 'old.pdf', buffer: await textPdf('same page', 'pay 100 dollars', 'end') });
  await tool(page, 'Compare two PDFs');
  await expect(page.getByText('Open the other PDF too')).toBeVisible();
  await openPdfs(page, { name: 'new.pdf', buffer: await textPdf('same page', 'pay 900 dollars', 'end', 'one more') });
  await page.getByRole('button', { name: /^old\.pdf/ }).click();
  const words = page.getByRole('region', { name: 'Comparison' });
  await expect(words.getByRole('status')).toHaveText('1 line removed, 2 added');
  await expect(words.locator('mark')).toHaveText(['100', '900']);
  await page.getByLabel('How the pages look').check();
  await expect(page.getByText('2 of 4 pages look different.')).toBeVisible();
  await expect(page.getByLabel('Page 2, with the differences marked')).toBeVisible();
  // Red and green show up on the page, and nothing is marked where both are the same.
  const colors = () => page.locator('.page canvas').evaluate((c: HTMLCanvasElement) => {
    if (c.width < 10) return null;
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height), n = { red: 0, green: 0 };
    for (let i = 0; i < data.length; i += 4) if (data[i] > data[i + 1] + 60) n.red++; else if (data[i + 1] > data[i] + 60) n.green++;
    return n.red > 5 && n.green > 5 ? 'both' : n.green > 5 ? 'green' : n.red > 5 ? 'red' : 'none';
  });
  await expect.poll(colors).toBe('both');
  await page.getByRole('button', { name: 'Next difference' }).click();
  await expect(page.getByLabel('Page 4, with the differences marked')).toBeVisible();
  await expect.poll(colors).toBe('green');
});
