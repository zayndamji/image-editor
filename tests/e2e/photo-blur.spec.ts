import type { Page } from '@playwright/test';
import { apply, drag, expect, look, open, save, test, tool } from './helpers';

/** Two flat halves with the same grain on every run. */
async function grainy(page: Page) {
  return Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(400, 400), x = c.getContext('2d')!, image = x.createImageData(400, 400);
    let seed = 7;
    for (let i = 0; i < 400 * 400; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const v = (i % 400 < 200 ? 70 : 180) + ((seed >> 16) % 31) - 15;
      image.data.set([v, v, v, 255], i * 4);
    }
    x.putImageData(image, 0, 0);
    return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }));
}
/** Black on the left, white on the right. */
async function edge(page: Page) {
  return Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(300, 300), x = c.getContext('2d')!;
    x.fillStyle = '#000'; x.fillRect(0, 0, 300, 300);
    x.fillStyle = '#fff'; x.fillRect(150, 0, 150, 300);
    return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }));
}
/** Upright black and white stripes, 3 px wide. */
async function stripes(page: Page) {
  return Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(300, 300), x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 300);
    x.fillStyle = '#000';
    for (let i = 0; i < 300; i += 6) x.fillRect(i, 0, 3, 300);
    return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }));
}
async function start(page: Page, name: string, file: Buffer) {
  await open(page, { name: 'a.png', buffer: file });
  await tool(page, name);
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
}
async function fill(page: Page, name: string, value: string) {
  await page.getByLabel(`${name} value`).fill(value);
  await page.getByLabel(`${name} value`).press('Tab');
}

test('blurs along the chosen direction', async ({ editor: page }) => {
  await start(page, 'Motion and zoom blur', await edge(page));
  await page.getByRole('button', { name: 'Motion', exact: true }).click();
  await fill(page, 'Strength', '100');
  await fill(page, 'Direction', '90');
  await apply(page);
  let { at } = await look(page, (await save(page)).bytes, [0.51, 0.5]);
  expect(at[0][0]).toBe(255); // up and down leaves the upright edge alone
  await fill(page, 'Direction', '0');
  await apply(page);
  ({ at } = await look(page, (await save(page)).bytes, [0.51, 0.5]));
  expect(at[0][0]).toBeGreaterThan(120);
  expect(at[0][0]).toBeLessThan(180);
});

test('zooms and spins around a clicked point', async ({ editor: page }) => {
  await start(page, 'Motion and zoom blur', await stripes(page));
  await page.getByRole('button', { name: 'Zoom', exact: true }).click();
  await fill(page, 'Strength', '100');
  await drag(page, [0.25, 0.5]);
  await expect(page.getByLabel('Center across value')).toHaveValue(/^2[45]/);
  await apply(page);
  let { at } = await look(page, (await save(page)).bytes, [0.255, 0.502], [0.9, 0.5]);
  expect(Math.abs(at[0][0] - 127)).toBeGreaterThan(80);
  expect(Math.abs(at[1][0] - 127)).toBeLessThan(70);
  await page.getByRole('button', { name: 'Spin' }).click();
  await apply(page);
  ({ at } = await look(page, (await save(page)).bytes, [0.255, 0.502], [0.9, 0.502]));
  expect(Math.abs(at[0][0] - 127)).toBeGreaterThan(80);
});

test('blurs around a drawn part only', async ({ editor: page }) => {
  await start(page, 'Background blur', await stripes(page));
  await drag(page, [0.3, 0.3], [0.7, 0.7]);
  await fill(page, 'Blur', '60');
  await apply(page);
  const { at } = await look(page, (await save(page)).bytes, [0.503, 0.5], [0.513, 0.5], [0.103, 0.1], [0.113, 0.1]);
  expect(Math.abs(at[0][0] - at[1][0])).toBe(255);
  expect(Math.abs(at[2][0] - at[3][0])).toBeLessThan(40);
});

test('blurs the background of the selected area, which it can take over', async ({ editor: page }) => {
  await start(page, 'Select an area', await stripes(page));
  await page.getByRole('button', { name: 'Start in the middle' }).click();
  await apply(page);
  await tool(page, 'Background blur');
  await page.getByRole('button', { name: 'Keep the selected area sharp' }).click();
  await apply(page);
  const { at } = await look(page, (await save(page)).bytes, [0.503, 0.5], [0.513, 0.5], [0.103, 0.1], [0.113, 0.1]);
  expect(Math.abs(at[0][0] - at[1][0])).toBe(255);
  expect(Math.abs(at[2][0] - at[3][0])).toBeLessThan(120);
});

test('takes grain out and keeps the edge', async ({ editor: page }) => {
  await start(page, 'Reduce noise', await grainy(page));
  await fill(page, 'Strength', '80');
  await apply(page);
  const points = Array.from({ length: 12 }, (_, i): [number, number] => [0.1 + i * 0.011, 0.3]);
  const { at } = await look(page, (await save(page)).bytes, ...points, [0.49, 0.5], [0.51, 0.5]);
  const flat = at.slice(0, 12).map((p) => p[0]);
  expect(Math.max(...flat) - Math.min(...flat)).toBeLessThan(10);
  expect(at[13][0] - at[12][0]).toBeGreaterThan(90);
});

test('offers these blurs for photos, and finds them by common words', async ({ editor: page }) => {
  const find = page.getByRole('searchbox', { name: 'Find a tool' });
  for (const [word, name] of [['bokeh', 'Background blur'], ['denoise', 'Reduce noise'], ['radial blur', 'Motion and zoom blur']]) {
    await find.fill(word);
    await expect(page.getByRole('navigation').locator('.tools button').first()).toContainText(name);
  }
});
