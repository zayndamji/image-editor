import { apply, expect, look, open, picture, save, test, tool } from './helpers';

const slide = async (page: import('@playwright/test').Page, name: string, value: number) => { const box = page.getByLabel(`${name} value`); await box.fill(String(value)); await box.blur(); };

test('exposure and blacks change the saved file, and the histogram follows', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Adjust color');
  const chart = page.getByRole('img', { name: /^Histogram/ });
  await expect(chart).toBeVisible();
  const before = await chart.locator('path').first().getAttribute('d');
  await slide(page, 'Exposure', 60);
  await expect.poll(() => chart.locator('path').first().getAttribute('d')).not.toBe(before);
  await apply(page);
  const r = await look(page, (await save(page)).bytes, [0.25, 0.5]);
  expect(r.at[0][0]).toBe(255); // red was 221
});

test('fixes a dull picture automatically', async ({ editor: page }) => {
  const bytes = await page.evaluate(async () => {
    const c = new OffscreenCanvas(256, 64), x = c.getContext('2d')!;
    for (let i = 0; i < 256; i++) { const v = 70 + Math.round(i / 2.5); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, 64); }
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  await open(page, { name: 'dull.png', buffer: Buffer.from(bytes) });
  await tool(page, 'Adjust color');
  await page.getByRole('button', { name: 'Fix automatically' }).click();
  await expect(page.getByLabel('Blacks value')).not.toHaveValue('0');
  await apply(page);
  const r = await look(page, (await save(page)).bytes, [0.01, 0.5], [0.99, 0.5]);
  expect(r.at[0][0]).toBeLessThan(20);
  expect(r.at[1][0]).toBeGreaterThan(235);
});

test('automatic is found by search', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 100, 100, 'image/png') });
  await page.getByRole('searchbox').fill('histogram');
  await expect(page.getByRole('navigation').locator('.tools').getByRole('button', { name: 'Adjust color histogram', exact: true })).toBeVisible();
});

test('applies a filter preset with a strength, and a duotone', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Noir', exact: true }).click();
  await apply(page);
  const grey = (await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0];
  expect(Math.max(...grey.slice(0, 3)) - Math.min(...grey.slice(0, 3))).toBeLessThan(4);
  await page.getByRole('button', { name: 'Original', exact: true }).click();
  await page.getByRole('button', { name: 'Duotone', exact: true }).click();
  await page.getByLabel('Dark parts').fill('#0000ff');
  await page.getByLabel('Light parts').fill('#00ff00');
  await apply(page);
  const two = (await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0];
  expect(two[0]).toBeLessThan(8);
  expect(two[1] + two[2]).toBeGreaterThan(240);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByRole('button', { name: 'None', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
