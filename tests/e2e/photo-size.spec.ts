import { unzipSync } from 'fflate';
import { apply, compress, expect, look, open, picture, save, test, tool } from './helpers';

test('resizes by megapixels, and keeps pixel art hard-edged', async ({ editor: page }) => {
  const bytes = await page.evaluate(async () => {
    const c = new OffscreenCanvas(2, 1), x = c.getContext('2d')!;
    x.fillStyle = '#f00'; x.fillRect(0, 0, 1, 1);
    x.fillStyle = '#00f'; x.fillRect(1, 0, 1, 1);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  await open(page, { name: 'dots.png', buffer: Buffer.from(bytes) });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('megapixels');
  await page.getByLabel('Megapixels').fill('0.02');
  await page.getByLabel('Megapixels').blur();
  await page.getByLabel(/hard pixel edges/).check();
  await apply(page);
  const r = await look(page, (await save(page)).bytes, [0.49, 0.5], [0.51, 0.5]);
  expect([r.w, r.h]).toEqual([200, 100]);
  expect(r.at).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
});

test('chooses the icon sizes, and saves a full favicon set', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 600, 600, 'image/png', true) });
  await page.getByLabel('Format').selectOption('ico');
  await page.getByLabel('256', { exact: true }).uncheck();
  await page.getByLabel('64', { exact: true }).check();
  await compress(page);
  const ico = (await save(page)).bytes;
  expect(ico[4]).toBe(4);
  expect([0, 1, 2, 3].map((i) => ico[6 + i * 16])).toEqual([16, 32, 48, 64]);
  await page.getByText('Full favicon set for a website').click();
  const zip = unzipSync(new Uint8Array((await save(page, 'Save favicon set')).bytes));
  expect(Object.keys(zip)).toContain('site.webmanifest');
  expect(Object.keys(zip)).toContain('head.html');
  expect(await look(page, Buffer.from(zip['android-chrome-512x512.png']))).toMatchObject({ w: 512, h: 512 });
  const touch = await look(page, Buffer.from(zip['apple-touch-icon.png']), [0.9, 0.5], [0.2, 0.5]);
  expect([touch.w, touch.at[0]]).toEqual([180, [255, 255, 255, 255]]);
  expect(touch.at[1][0]).toBeGreaterThan(200);
  await page.getByLabel('64', { exact: true }).uncheck(); // settings are remembered, so put it back
});

test('splits by piece size and at chosen places', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 250, 100, 'image/png') });
  await page.getByLabel('Format').selectOption('png');
  await tool(page, 'Split into pieces');
  await page.getByLabel('Cut into').selectOption('size');
  await page.getByLabel('Piece width').fill('100');
  await page.getByLabel('Piece width').blur();
  let zip = unzipSync(new Uint8Array((await save(page, 'Save 3 pieces as a zip')).bytes));
  expect(await look(page, Buffer.from(zip['a-row1-column3.png']))).toMatchObject({ w: 50, h: 100 });
  await page.getByLabel('Cut into').selectOption('cuts');
  await page.getByLabel('Cut at, from the left').fill('30');
  await page.getByLabel('Cut at, from the top').fill('40');
  zip = unzipSync(new Uint8Array((await save(page, 'Save 4 pieces as a zip')).bytes));
  expect(await look(page, Buffer.from(zip['a-row2-column2.png']))).toMatchObject({ w: 220, h: 60 });
});
