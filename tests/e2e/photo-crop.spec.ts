import { apply, expect, look, open, picture, save, test, tool } from './helpers';

test('crops to a circle with clear corners', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Crop');
  await page.getByRole('button', { name: 'Circle', exact: true }).click();
  await apply(page);
  const r = await look(page, (await save(page)).bytes, [0.02, 0.02], [0.5, 0.5]);
  expect([r.w, r.h]).toEqual([200, 200]);
  expect([r.at[0][3], r.at[1][3]]).toEqual([0, 255]);
  await page.getByRole('button', { name: '1:1', exact: true }).click();
  await apply(page);
  expect((await look(page, (await save(page)).bytes, [0.02, 0.02])).at[0][3]).toBe(255);
});

test('crops to a ratio of your own', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 300, 'image/png') });
  await tool(page, 'Crop');
  await page.getByText('Your own ratio').click();
  await page.getByLabel('Ratio, across').fill('2');
  await page.getByLabel('Ratio, up').fill('5');
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await apply(page);
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 120, h: 300 });
});

test('trims empty edges', async ({ editor: page }) => {
  const bytes = await page.evaluate(async () => {
    const c = new OffscreenCanvas(200, 120), x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, 200, 120);
    x.fillStyle = '#d00'; x.fillRect(30, 20, 80, 50);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  await open(page, { name: 'a.png', buffer: Buffer.from(bytes) });
  await tool(page, 'Crop');
  await page.getByRole('button', { name: 'Trim empty edges' }).click();
  await apply(page);
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 80, h: 50 });
  await page.getByRole('button', { name: 'Trim empty edges' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'no empty edges' })).toBeVisible();
});
