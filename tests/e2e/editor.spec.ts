import { unzipSync } from 'fflate';
import { detectFormat } from '../../src/lib/files';
import { done, expect, look, open, picture, save, test, tool } from './helpers';

test('compresses a JPG and saves it', async ({ editor: page }) => {
  const buffer = await picture(page, 1200, 800);
  await open(page, { name: 'photo.jpg', buffer });
  const out = await save(page);
  expect(out.name).toBe('photo-edited.jpg');
  expect(out.bytes.length).toBeLessThan(buffer.length * 0.7);
  expect(await look(page, out.bytes)).toMatchObject({ w: 1200, h: 800 });
});

test('writes every format', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 600, 400) });
  for (const [option, format, name] of [['png', 'png', 'photo.png'], ['webp', 'webp', 'photo.webp'], ['avif', 'avif', 'photo.avif']]) {
    await page.getByLabel('Format').selectOption(option);
    await done(page);
    const out = await save(page);
    expect(out.name).toBe(name);
    expect(detectFormat(out.bytes)).toBe(format);
    const { w, h, at } = await look(page, out.bytes, [0.25, 0.5]);
    expect([w, h]).toEqual([600, 400]);
    expect(at[0][0]).toBeGreaterThan(190);
    expect(at[0][1]).toBeLessThan(25);
  }
});

test('keeps every pixel of a PNG when asked', async ({ editor: page }) => {
  const buffer = await picture(page, 300, 200, 'image/png');
  await open(page, { name: 'a.png', buffer });
  await page.getByLabel(/Keep every pixel/).check();
  await done(page);
  const out = await save(page), points = Array.from({ length: 200 }, (_, i) => [(i % 20) / 20, i / 200] as [number, number]);
  expect(await look(page, out.bytes, ...points)).toEqual(await look(page, buffer, ...points));
  expect(out.bytes.length).toBeLessThanOrEqual(buffer.length);
});

test('reaches a file size, and shrinks the image only when allowed', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 1600, 1200) });
  await page.getByLabel('A file size').check();
  await page.getByLabel('Largest size in KB').fill('150');
  await page.getByLabel('Largest size in KB').press('Tab');
  await done(page);
  let out = await save(page);
  expect(out.bytes.length).toBeLessThanOrEqual(150_000);
  expect(out.bytes.length).toBeGreaterThan(110_000);
  await page.getByLabel('Largest size in KB').fill('12');
  await page.getByLabel('Largest size in KB').press('Tab');
  await done(page);
  await expect(page.getByText(/as small as it gets/)).toBeVisible();
  await page.getByLabel(/Make the image smaller/).check();
  await done(page);
  out = await save(page);
  expect(out.bytes.length).toBeLessThanOrEqual(12_000);
  expect((await look(page, out.bytes)).w).toBeLessThan(1600);
});

test('crops by dragging, by ratio and by numbers', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 1000, 600, 'image/png') });
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await done(page);
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 600, h: 600 });
  await page.getByRole('button', { name: 'Free' }).click();
  await page.getByRole('button', { name: 'Reset' }).click();
  const crop = page.getByRole('application'), all = (await crop.boundingBox())!;
  await page.mouse.move(all.x, all.y + all.height / 2); // left edge to the middle
  await page.mouse.down();
  await page.mouse.move(all.x + all.width * 0.3, all.y + all.height / 2, { steps: 4 });
  await page.mouse.move(all.x + all.width * 0.55, all.y + all.height / 2, { steps: 4 });
  await page.mouse.up();
  await done(page);
  const half = await look(page, (await save(page)).bytes, [0.05, 0.5]);
  expect(Math.abs(half.w - 450)).toBeLessThan(6);
  expect(half.h).toBe(600);
  expect(half.at[0][0] > 190 && half.at[0][1] < 25).toBe(false); // the red half is gone
  await page.getByLabel('Width').fill('320');
  await page.getByLabel('Width').press('Tab');
  await done(page);
  expect((await look(page, (await save(page)).bytes)).w).toBe(320);
});

test('turns, flips, and undoes', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 400, 200, 'image/png') });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await done(page);
  let r = await look(page, (await save(page)).bytes, [0.5, 0.25], [0.5, 0.75]);
  expect([r.w, r.h]).toEqual([200, 400]);
  expect(r.at[0][0]).toBeGreaterThan(190); // red was on the left, now on top
  await page.keyboard.press('ControlOrMeta+z');
  await page.getByRole('button', { name: 'Flip across' }).click();
  await done(page);
  r = await look(page, (await save(page)).bytes, [0.75, 0.5]);
  expect([r.w, r.h]).toEqual([400, 200]);
  expect(r.at[0][0]).toBeGreaterThan(190);
  await page.getByLabel('Straighten', { exact: true }).fill('8');
  await done(page);
  r = await look(page, (await save(page)).bytes, [0, 0], [0.999, 0], [0, 0.999], [0.999, 0.999]);
  expect(r.at.every((c) => c[3] === 255)).toBe(true); // no empty corners
});

test('resizes and adds a frame', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 800, 400, 'image/png') });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('width');
  await page.getByLabel('Pixels').fill('200');
  await page.getByLabel('Pixels').press('Tab');
  await tool(page, 'Border and corners');
  await page.getByLabel('Rounded corners', { exact: true }).fill('20');
  await page.getByLabel('Space around', { exact: true }).fill('10');
  await done(page);
  const r = await look(page, (await save(page)).bytes, [0, 0], [0.3, 0.5]);
  expect([r.w, r.h]).toEqual([220, 120]);
  expect(r.at[0]).toEqual([255, 255, 255, 255]);
  expect(r.at[1][0]).toBeGreaterThan(190);
});

test('changes colours and removes one', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 300, 300, 'image/png') });
  await tool(page, 'Transparency');
  await page.getByLabel('Make one color transparent').check();
  await page.getByLabel('Color to remove').fill('#dd0000');
  await done(page);
  expect((await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0][3]).toBe(0);
  await page.getByRole('button', { name: 'Reset' }).click();
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Grayscale' }).click();
  await done(page);
  const [r, g, b] = (await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0];
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(3);
});

test('hides an area and it stays put after a crop', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Hide an area');
  const box = (await page.locator('.image').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4, { steps: 5 });
  await page.mouse.up();
  await done(page);
  let r = await look(page, (await save(page)).bytes, [0.25, 0.25], [0.25, 0.6]);
  expect(r.at[0].slice(0, 3)).toEqual([0, 0, 0]);
  expect(r.at[1][0]).toBeGreaterThan(190);
  await tool(page, 'Crop');
  await page.getByLabel('Width').fill('400');
  await page.getByLabel('Width').press('Tab');
  await done(page);
  r = await look(page, (await save(page)).bytes, [0.5, 0.25]);
  expect(r.w).toBe(400);
  expect(r.at[0].slice(0, 3)).toEqual([0, 0, 0]);
});

test('adds text', async ({ editor: page }) => {
  const buffer = await picture(page, 400, 400, 'image/png', true);
  await open(page, { name: 'a.png', buffer });
  await tool(page, 'Text');
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByLabel('Text', { exact: true }).fill('████');
  await done(page);
  expect((await look(page, (await save(page)).bytes, [0.48, 0.5])).at[0].slice(0, 3)).toEqual([255, 255, 255]);
});

test('edits many images and saves them in one zip', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 400, 300) }, { name: 'b.jpg', buffer: await picture(page, 300, 500) });
  await tool(page, 'Crop');
  await page.getByLabel(/Change all 2/).check();
  await page.getByRole('button', { name: '1:1' }).click();
  await done(page);
  const zip = unzipSync(new Uint8Array((await save(page, 'Save all 2 as a zip')).bytes));
  expect(Object.keys(zip)).toEqual(['a-edited.jpg', 'b-edited.jpg']);
  for (const file of Object.values(zip)) expect(await look(page, Buffer.from(file))).toMatchObject({ w: 300, h: 300 });
});

test('finds tools by what they do, and explains files it cannot open', async ({ editor: page }) => {
  await page.getByLabel('Find a tool').fill('watermark');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Text' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: '', buffer: Buffer.from('hello') });
  await expect(page.getByRole('alert')).toContainText('notes.txt is not an image');
});

test('blocks uploads', async ({ page, app }) => {
  await page.goto(app);
  const sent = await page.evaluate(() => fetch('https://example.com/', { method: 'POST', body: 'x', mode: 'no-cors' }).then(() => true, () => false));
  expect(sent).toBe(false);
});

test('works offline after one visit', async ({ page, app, context }) => {
  test.skip(app.startsWith('file:'), 'the single file is always offline');
  await page.goto(app);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 300, 200) });
  await page.getByLabel('Format').selectOption('avif');
  await done(page);
  expect(detectFormat((await save(page)).bytes)).toBe('avif');
});

test('fits a phone: no sideways scrolling, and tool names do not overlap', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 400, 300) });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const cut = await page.locator('nav .tools button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1).length);
  expect(cut).toBe(0);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  expect((await page.locator('.stage').boundingBox())!.height).toBeGreaterThan(150);
});
