import { unzipSync } from 'fflate';
import { apply, compress, expect, look, open, picture, save, test, tool } from './helpers';

const day = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

test('saves a recipe and uses it on many files, after a reload too, and undoes it', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 400, 200, 'image/png') });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('percent');
  await apply(page);
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Grayscale' }).click();
  await apply(page);
  await tool(page, 'Compress and convert');
  await page.getByLabel('Format').selectOption('webp');
  await tool(page, 'Recipes and file names');
  await page.getByLabel('Name of the recipe').fill('Small grey');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('list', { name: 'Saved recipes' })).toContainText('Resize, looks and blur. WebP');

  await page.reload();
  await open(page, { name: 'b.jpg', buffer: await picture(page, 300, 300) }, { name: 'c.png', buffer: await picture(page, 100, 60, 'image/png') });
  await tool(page, 'Recipes and file names');
  await page.getByRole('button', { name: 'Use on all 2' }).click();
  const files = unzipSync(new Uint8Array((await save(page, 'Save all 2 as a zip')).bytes));
  expect(Object.keys(files)).toEqual(['b.webp', 'c.webp']);
  const b = await look(page, Buffer.from(files['b.webp']), [0.25, 0.5]);
  expect([b.w, b.h]).toEqual([150, 150]);
  const [r, g, bl] = b.at[0];
  expect(Math.abs(r - g) + Math.abs(g - bl)).toBeLessThan(6);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete Small grey' }).click();
  await expect(page.getByRole('list', { name: 'Saved recipes' })).toHaveCount(0);
});

test('names saved files from a pattern, or as typed for one file', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 120, 80, 'image/png') }, { name: 'b.png', buffer: await picture(page, 60, 40, 'image/png') });
  await tool(page, 'Recipes and file names');
  await page.getByLabel('Name saved files like this').fill('{date} trip {number} {size}');
  await expect(page.locator('#options')).toContainText(`${day()} trip 1 120x80`);
  await tool(page, 'Compress and convert');
  await compress(page, 'jpeg');
  expect((await save(page)).name).toBe(`${day()} trip 1 120x80.jpg`);
  await page.getByLabel('Save as').fill('beach: day/one');
  expect((await save(page)).name).toBe('beach- day-one.jpg');
  const files = unzipSync(new Uint8Array((await save(page, 'Save all 2 as a zip')).bytes));
  expect(Object.keys(files)).toEqual(['beach- day-one.jpg', `${day()} trip 2 60x40.png`]);
});

test('saves an unchanged file under a typed name, with its bytes as they were', async ({ editor: page }) => {
  const buffer = await picture(page, 60, 40, 'image/png');
  await open(page, { name: 'a.png', buffer });
  await expect(page.getByLabel('Save as')).toHaveAttribute('placeholder', 'a.png');
  await page.getByLabel('Save as').fill('copy');
  const out = await save(page);
  expect(out.name).toBe('copy.png');
  expect(out.bytes.equals(buffer)).toBe(true);
});

test('ignores damaged saved recipes', async ({ editor: page }) => {
  await page.evaluate(() => { localStorage.setItem('recipes', '{"list":[null,{"name":1},{"name":"odd","edits":{"resize":5},"settings":{}}]}'); localStorage.setItem('names', 'not json'); });
  await page.reload();
  await open(page, { name: 'a.png', buffer: await picture(page, 60, 40, 'image/png') });
  await tool(page, 'Recipes and file names');
  await page.getByRole('button', { name: 'Use on this image' }).click();
  await expect(page.locator('#options')).toContainText('This file would be a');
});
