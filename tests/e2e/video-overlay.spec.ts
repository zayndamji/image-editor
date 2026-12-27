import type { Page } from '@playwright/test';
import { apply, expect, look, save, test, tool } from './helpers';
import { openVideo, red, watch } from './video-helpers';

// phone.mov is 240 x 320 and 4 seconds long. Its left side is red.
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  const r = (await page.locator('.image').boundingBox())!, at = ([u, v]: [number, number]) => [r.x + u * r.width, r.y + v * r.height] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 4 });
  await page.mouse.up();
};
const fill = async (page: Page, label: string, value: string) => { const box = page.getByLabel(label, { exact: true }); await box.fill(value); await box.blur(); };
/** The colour on screen, as fractions of the picture. */
const shown = async (page: Page, u: number, v: number) => {
  const bytes = await page.locator('.image').screenshot();
  return (await look(page, bytes, [u, v])).at[0];
};
const blue = ([r, g, b]: number[]) => b > 180 && r < 70 && g < 70;

test('covers an area of a video, only between two times', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Hide an area');
  await drag(page, [0.1, 0.3], [0.4, 0.7]);
  await page.getByLabel('Color', { exact: true }).fill('#0000ff');
  await expect.poll(async () => blue(await shown(page, 0.2, 0.4))).toBe(true);
  await page.getByLabel('Only part of the time').check();
  await fill(page, 'From', '1');
  await fill(page, 'Until', '0:02.5');
  await expect.poll(async () => red(await shown(page, 0.2, 0.4))).toBe(true); // the video is at its start
  await apply(page);
  const { bytes } = await save(page), at = async (time: number) => (await watch(page, bytes, time, [0.2, 0.5], [0.05, 0.5])).at;
  expect(red((await at(0.5))[0])).toBe(true);
  const during = await at(1.7);
  expect(blue(during[0])).toBe(true);
  expect(red(during[1])).toBe(true);
  expect(red((await at(3))[0])).toBe(true);
});

test('keeps the times in step with a trim and another speed', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Hide an area');
  await drag(page, [0.1, 0.3], [0.4, 0.7]);
  await page.getByLabel('Color', { exact: true }).fill('#0000ff');
  await page.getByLabel('Only part of the time').check();
  await fill(page, 'From', '2');
  await fill(page, 'Until', '3');
  await apply(page);
  await tool(page, 'Trim');
  await page.getByLabel('Start', { exact: true }).first().fill('1');
  await page.getByLabel('Start', { exact: true }).first().blur();
  await apply(page);
  const cut = (await save(page)).bytes;
  expect(red((await watch(page, cut, 0.5, [0.2, 0.5])).at[0])).toBe(true);
  expect(blue((await watch(page, cut, 1.5, [0.2, 0.5])).at[0])).toBe(true);
  expect(red((await watch(page, cut, 2.5, [0.2, 0.5])).at[0])).toBe(true);
  await tool(page, 'Speed and direction');
  await fill(page, 'Speed value', '50');
  await apply(page);
  const slow = (await save(page)).bytes;
  expect(red((await watch(page, slow, 1.5, [0.2, 0.5])).at[0])).toBe(true);
  expect(blue((await watch(page, slow, 3, [0.2, 0.5])).at[0])).toBe(true);
});

test('blurs an area without showing what is under it', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Hide an area');
  await drag(page, [0.3, 0.3], [0.6, 0.7]); // its second block mixes red with what is right of it
  await page.getByLabel('Cover with').selectOption('pixelate');
  await fill(page, 'Strength value', '100');
  await apply(page);
  const { at } = await watch(page, (await save(page)).bytes, 1, [0.47, 0.5], [0.1, 0.5]);
  expect(red(at[1])).toBe(true);
  expect(red(at[0])).toBe(false);
});

test('puts text, a picture and a drawing on a video, a GIF and a saved frame', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Text');
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByLabel('Text', { exact: true }).fill('████');
  await page.getByLabel('Color', { exact: true }).fill('#0000ff');
  await fill(page, 'Size value', '20');
  await expect.poll(async () => blue(await shown(page, 0.45, 0.5))).toBe(true);
  await apply(page);
  await tool(page, 'Picture on top');
  const logo = await page.evaluate(async () => {
    const c = new OffscreenCanvas(40, 40), x = c.getContext('2d')!;
    x.fillStyle = '#00ff00'; x.fillRect(0, 0, 40, 40);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  await page.locator('.options input[type=file], aside input[type=file]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(logo) });
  await drag(page, [0.5, 0.5], [0.2, 0.2]);
  await apply(page);
  await tool(page, 'Draw and annotate');
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await page.getByLabel('Fill it in').check();
  await page.getByLabel('Color', { exact: true }).fill('#ffff00');
  await drag(page, [0.1, 0.8], [0.4, 0.95]);
  await apply(page);
  const good = (at: number[][]) => {
    expect(blue(at[0])).toBe(true);
    expect(at[1][1]).toBeGreaterThan(200); expect(at[1][0]).toBeLessThan(90);
    expect(at[2][0]).toBeGreaterThan(200); expect(at[2][1]).toBeGreaterThan(200); expect(at[2][2]).toBeLessThan(90);
  };
  const points: [number, number][] = [[0.45, 0.5], [0.2, 0.2], [0.25, 0.87]];
  good((await watch(page, (await save(page)).bytes, 1, ...points)).at);
  await tool(page, 'Save frames');
  good((await look(page, (await save(page, 'Save this frame')).bytes, ...points)).at);
  await tool(page, 'Compress and convert');
  await page.getByLabel('Format').selectOption('gif');
  await page.getByRole('button', { name: 'Make a GIF', exact: true }).click();
  await expect(page.locator('.document')).toContainText('GIF', { timeout: 20_000 });
  good((await look(page, (await save(page)).bytes, ...points)).at);
});

test('picks a color from the video on screen', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Text');
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('button', { name: 'Pick' }).click();
  const r = (await page.locator('.image').boundingBox())!;
  await page.mouse.click(r.x + r.width * 0.1, r.y + r.height * 0.1);
  await expect(page.getByLabel('Color', { exact: true })).not.toHaveValue('#ffffff');
  const hex = await page.getByLabel('Color', { exact: true }).inputValue();
  expect(red([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))).toBe(true);
});
