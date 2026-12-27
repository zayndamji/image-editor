import { apply, expect, look, open, picture, save, test, tool } from './helpers';
import { openVideo, red, watch } from './video-helpers';

// phone.mov is 240 x 320. Its left side is red.
test('fits a video into another shape over a blurred copy of itself', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('exact');
  await page.getByRole('button', { name: '16:9' }).click();
  await page.getByLabel('If the shape differs').selectOption('contain');
  await page.getByLabel('Fill the space with').selectOption('blur');
  await apply(page);
  const seen = await watch(page, (await save(page)).bytes, 1, [0.1, 0.5], [0.32, 0.5], [0.95, 0.5]);
  expect(seen).toMatchObject({ w: 568, h: 320 });
  expect(seen.at[0][0]).toBeGreaterThan(120); // red, from the enlarged left side
  expect(seen.at[0][1]).toBeLessThan(90);
  expect(red(seen.at[1])).toBe(true);
  expect(red(seen.at[2])).toBe(false);
});

test('does the same for a photo', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 200, 400, 'image/png') });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('exact');
  await page.getByRole('button', { name: '1:1' }).click();
  await page.getByLabel('If the shape differs').selectOption('contain');
  await page.getByLabel('Fill the space with').selectOption('blur');
  await apply(page);
  const seen = await look(page, (await save(page)).bytes, [0.05, 0.5], [0.3, 0.5]);
  expect(seen).toMatchObject({ w: 400, h: 400 });
  expect(seen.at[0][0]).toBeGreaterThan(150);
  expect(seen.at[0][3]).toBe(255);
});

test('puts a border and rounded corners around a video', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Border and corners');
  for (const [name, value] of [['Border', '10'], ['Space around', '10'], ['Rounded corners', '20']]) { await page.getByLabel(`${name} value`, { exact: true }).fill(value); await page.getByLabel(`${name} value`, { exact: true }).blur(); }
  await page.getByLabel('Border color').fill('#0000ff');
  await page.getByLabel('Space color').fill('#00ff00');
  await apply(page);
  const seen = await watch(page, (await save(page)).bytes, 1, [0.03, 0.5], [0.11, 0.5], [0.25, 0.5]);
  expect(seen).toMatchObject({ w: 336, h: 416 });
  expect(seen.at[0][1]).toBeGreaterThan(200); expect(seen.at[0][0]).toBeLessThan(80);
  expect(seen.at[1][2]).toBeGreaterThan(200); expect(seen.at[1][0]).toBeLessThan(80);
  expect(red(seen.at[2])).toBe(true);
});
