import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { detectFormat } from '../../src/lib/files';
import { applyToAll, compress, expect, look, open, picture, save, test, tool } from './helpers';

test('is called Media editor', async ({ editor: page }) => {
  await expect(page).toHaveTitle('Media editor');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Media editor');
  const icon = await page.locator('link[rel=icon]').evaluate(async (l: HTMLLinkElement) => { const i = new Image(); i.src = l.href; await i.decode(); return i.width; });
  expect(icon).toBeGreaterThan(0);
});

test('compresses a JPG and saves it', async ({ editor: page }) => {
  const buffer = await picture(page, 1200, 800);
  await open(page, { name: 'photo.jpg', buffer });
  await compress(page, 'jpeg');
  const out = await save(page);
  expect(out.name).toBe('photo-edited.jpg');
  expect(out.bytes.length).toBeLessThan(buffer.length * 0.7);
  expect(await look(page, out.bytes)).toMatchObject({ w: 1200, h: 800 });
});

test('writes every format', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 600, 400) });
  for (const [option, format, name] of [['png', 'png', 'photo.png'], ['webp', 'webp', 'photo.webp'], ['avif', 'avif', 'photo.avif']]) {
    await compress(page, option);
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
  await page.getByLabel('Format').selectOption('png');
  await page.getByLabel(/Keep every pixel/).check();
  await compress(page);
  const out = await save(page), points = Array.from({ length: 200 }, (_, i) => [(i % 20) / 20, i / 200] as [number, number]);
  expect(await look(page, out.bytes, ...points)).toEqual(await look(page, buffer, ...points));
  expect(out.bytes.length).toBeLessThanOrEqual(buffer.length);
});

test('reaches a file size, and shrinks the image only when allowed', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 1600, 1200) });
  await page.getByLabel('Format').selectOption('jpeg');
  await page.getByLabel('A file size').check();
  await page.getByLabel('Largest size in KB').fill('150');
  await page.getByLabel('Largest size in KB').press('Tab');
  await compress(page);
  let out = await save(page);
  expect(out.bytes.length).toBeLessThanOrEqual(150_000);
  expect(out.bytes.length).toBeGreaterThan(110_000);
  await page.getByLabel('Largest size in KB').fill('12');
  await page.getByLabel('Largest size in KB').press('Tab');
  await compress(page);
  await expect(page.getByText(/as small as it gets/)).toBeVisible();
  await page.getByLabel(/Make the image smaller/).check();
  await compress(page);
  out = await save(page);
  expect(out.bytes.length).toBeLessThanOrEqual(12_000);
  expect((await look(page, out.bytes)).w).toBeLessThan(1600);
});

test('crops by dragging, by ratio and by numbers', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 1000, 600, 'image/png') });
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 600, h: 600 });
  await page.getByRole('button', { name: 'Free' }).click();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  const crop = page.getByRole('application'), all = (await crop.boundingBox())!;
  await page.mouse.move(all.x, all.y + all.height / 2); // left edge to the middle
  await page.mouse.down();
  await page.mouse.move(all.x + all.width * 0.3, all.y + all.height / 2, { steps: 4 });
  await page.mouse.move(all.x + all.width * 0.55, all.y + all.height / 2, { steps: 4 });
  await page.mouse.up();
  const half = await look(page, (await save(page)).bytes, [0.05, 0.5]);
  expect(Math.abs(half.w - 450)).toBeLessThan(6);
  expect(half.h).toBe(600);
  expect(half.at[0][0] > 190 && half.at[0][1] < 25).toBe(false); // the red half is gone
  await page.getByLabel('Width').fill('320');
  await page.getByLabel('Width').press('Tab');
  expect((await look(page, (await save(page)).bytes)).w).toBe(320);
});

test('turns, flips, and undoes', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 400, 200, 'image/png') });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  let r = await look(page, (await save(page)).bytes, [0.5, 0.25], [0.5, 0.75]);
  expect([r.w, r.h]).toEqual([200, 400]);
  expect(r.at[0][0]).toBeGreaterThan(190); // red was on the left, now on top
  await page.keyboard.press('ControlOrMeta+z');
  await page.getByRole('button', { name: 'Flip across' }).click();
  r = await look(page, (await save(page)).bytes, [0.75, 0.5]);
  expect([r.w, r.h]).toEqual([400, 200]);
  expect(r.at[0][0]).toBeGreaterThan(190);
  await page.getByLabel('Straighten', { exact: true }).fill('8');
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
  const r = await look(page, (await save(page)).bytes, [0, 0], [0.3, 0.5]);
  expect([r.w, r.h]).toEqual([220, 120]);
  expect(r.at[0]).toEqual([255, 255, 255, 255]);
  expect(r.at[1][0]).toBeGreaterThan(190);
});

test('resizes to an exact size three ways', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 800, 400, 'image/png') });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('exact');
  await page.getByLabel('Width', { exact: true }).fill('200');
  await page.getByLabel('Height', { exact: true }).fill('200');
  await page.getByLabel('Height', { exact: true }).blur();
  const get = async () => look(page, (await save(page)).bytes, [0.25, 0.05], [0.25, 0.5]);
  const cut = await get();
  expect([cut.w, cut.h]).toEqual([200, 200]);
  expect(cut.at[0][0]).toBeGreaterThan(190); // red up to the edge
  await page.getByLabel('If the shape differs').selectOption('contain');
  await page.getByLabel('Space color').fill('#0000ff');
  const spaced = await get();
  expect([spaced.w, spaced.h]).toEqual([200, 200]);
  expect(spaced.at[0]).toEqual([0, 0, 255, 255]);
  expect(spaced.at[1][0]).toBeGreaterThan(190);
  await page.getByLabel('Transparent space').check();
  expect((await get()).at[0][3]).toBe(0);
});

test('lifts shadows, and bends a curve by dragging and by keyboard', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 300, 300, 'image/png') });
  const middle = async () => (await look(page, (await save(page)).bytes, [0.75, 0.5])).at[0].slice(0, 3).reduce((a, b) => a + b);
  await tool(page, 'Adjust color');
  await page.getByLabel('Shadows', { exact: true }).fill('80');
  const before = (await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0];
  expect(before[0]).toBeLessThan(230); // strong red is not a shadow
  const lifted = await middle();
  await tool(page, 'Curves');
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  const box = (await page.getByRole('group', { name: 'Curve' }).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.6, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('slider', { name: 'Point 2 of 3' })).toBeFocused();
  expect((await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0][0]).toBeLessThan(before[0] - 60);
  await page.getByRole('slider', { name: 'Point 2 of 3' }).press('Delete');
  await expect(page.getByRole('slider', { name: 'Point 2 of 2' })).toBeVisible();
  await tool(page, 'Adjust color');
  await page.getByLabel('Shadows', { exact: true }).fill('10');
  expect(await middle()).toBeLessThan(lifted);
});

test('changes colours and removes one', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 300, 300, 'image/png') });
  await tool(page, 'Transparency');
  await page.getByLabel('Make one color transparent').check();
  await page.getByLabel('Color to remove').fill('#dd0000');
  expect((await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0][3]).toBe(0);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Grayscale' }).click();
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
  let r = await look(page, (await save(page)).bytes, [0.25, 0.25], [0.25, 0.6]);
  expect(r.at[0].slice(0, 3)).toEqual([0, 0, 0]);
  expect(r.at[1][0]).toBeGreaterThan(190);
  await tool(page, 'Crop');
  await page.getByLabel('Width').fill('400');
  await page.getByLabel('Width').press('Tab');
  r = await look(page, (await save(page)).bytes, [0.5, 0.25]);
  expect(r.w).toBe(400);
  expect(r.at[0].slice(0, 3)).toEqual([0, 0, 0]);
});

const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  const b = (await page.locator('.image').boundingBox())!, at = ([u, v]: [number, number]) => [b.x + b.width * u, b.y + b.height * v] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 6 });
  await page.mouse.up();
};
const blue = ([r, g, b]: number[]) => r < 40 && g < 40 && b > 215;

test('draws an arrow that stays put after a crop, then a filled box', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Draw and annotate');
  await page.getByRole('button', { name: 'Arrow', exact: true }).click();
  await page.getByLabel('Color', { exact: true }).fill('#0000ff');
  await page.getByLabel('Thickness value').fill('3');
  await page.getByLabel('Thickness value').blur();
  await drag(page, [0.1, 0.5], [0.4, 0.5]);
  const first = await look(page, (await save(page)).bytes, [0.2, 0.5], [0.38, 0.5], [0.2, 0.6]);
  expect([blue(first.at[0]), blue(first.at[1]), blue(first.at[2])]).toEqual([true, true, false]);
  await page.getByRole('button', { name: 'Box', exact: true }).click();
  await page.getByLabel('Fill it in').check();
  await drag(page, [0.6, 0.6], [0.8, 0.8]);
  await tool(page, 'Crop');
  await page.getByLabel('Width').fill('400'); // the left half
  await page.getByLabel('From left').fill('0');
  await page.getByLabel('From left').blur();
  const r = await look(page, (await save(page)).bytes, [0.4, 0.5]);
  expect(r.w).toBe(400);
  expect(blue(r.at[0])).toBe(true);
});

test('draws by hand, then moves and removes what was drawn', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Draw and annotate');
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await page.getByLabel('Color', { exact: true }).fill('#0000ff');
  await page.getByLabel('Thickness value').fill('4');
  await page.getByLabel('Thickness value').blur();
  await drag(page, [0.1, 0.2], [0.4, 0.2]);
  await drag(page, [0.1, 0.8], [0.4, 0.8]);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await drag(page, [0.2, 0.2], [0.2, 0.4]);
  const moved = await look(page, (await save(page)).bytes, [0.2, 0.2], [0.2, 0.4], [0.2, 0.8]);
  expect(moved.at.map(blue)).toEqual([false, true, true]);
  await drag(page, [0.2, 0.8], [0.2, 0.8]);
  await page.keyboard.press('Delete');
  expect((await look(page, (await save(page)).bytes, [0.2, 0.4], [0.2, 0.8])).at.map(blue)).toEqual([true, false]);
});

test('picks a color from the image', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Transparency');
  await page.getByLabel('Make one color transparent').check();
  await page.getByRole('button', { name: 'Pick' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Click the image')).toHaveCount(0);
  await page.getByRole('button', { name: 'Pick' }).click();
  await drag(page, [0.25, 0.5], [0.25, 0.5]);
  await expect(page.getByLabel('Color to remove')).toHaveValue('#dd0000');
  expect((await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0][3]).toBe(0);
});

test('adds text', async ({ editor: page }) => {
  const buffer = await picture(page, 400, 400, 'image/png', true);
  await open(page, { name: 'a.png', buffer });
  await tool(page, 'Text');
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByLabel('Text', { exact: true }).fill('████');
  expect((await look(page, (await save(page)).bytes, [0.48, 0.5])).at[0].slice(0, 3)).toEqual([255, 255, 255]);
});

test('edits many images and saves them in one zip', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 400, 300) }, { name: 'b.jpg', buffer: await picture(page, 300, 500) });
  await tool(page, 'Crop');
  await page.getByRole('button', { name: '1:1' }).click();
  await applyToAll(page);
  const zip = unzipSync(new Uint8Array((await save(page, 'Save all 2 as a zip')).bytes));
  expect(Object.keys(zip)).toEqual(['a-edited.jpg', 'b-edited.jpg']);
  for (const file of Object.values(zip)) expect(await look(page, Buffer.from(file))).toMatchObject({ w: 300, h: 300 });
});

test('finds tools by what they do, and explains files it cannot open', async ({ editor: page }) => {
  await page.getByLabel('Find a tool').fill('watermark');
  await page.keyboard.press('Enter');
  await expect(page.locator('.tools').getByRole('button', { name: 'Text', exact: true })).toHaveAttribute('aria-current', 'true');
  // PDFs and ZIP files open now, so this needs a kind of file that still can't be opened.
  await page.locator('input[type=file]').setInputFiles({ name: 'setup.exe', mimeType: '', buffer: Buffer.from([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]) });
  await expect(page.getByRole('alert')).toContainText('setup.exe is not a file this editor can open');
});

test('blocks uploads, from the page and from its workers', async ({ page }) => {
  await page.goto('/');
  const sent = await page.evaluate(() => fetch('https://example.com/', { method: 'POST', body: 'x', mode: 'no-cors' }).then(() => true, () => false));
  expect(sent).toBe(false);
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 300, 200) });
  await compress(page, 'webp');
  expect(page.workers().length).toBeGreaterThan(0);
  for (const worker of page.workers()) {
    expect(await worker.evaluate(() => fetch('https://example.com/', { method: 'POST', body: 'x', mode: 'no-cors' }).then(() => true, () => false))).toBe(false);
  }
});

test('works offline after one visit', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 300, 200) });
  await compress(page, 'avif');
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

test('runs nothing until asked', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 600, 400) });
  await page.waitForTimeout(600);
  await expect(page.locator('.document')).toContainText('original');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Grayscale' }).click(); // only a preview
  await expect(page.locator('.document')).toContainText('original');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Grayscale' }).click();
  await expect(page.locator('.document')).toContainText('original'); // applied, but still no file made
  const [r, g] = (await look(page, (await save(page)).bytes, [0.25, 0.5])).at[0];
  expect(Math.abs(r - g)).toBeLessThan(3);
});

test('a covered area stays when another tool is opened', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 400, 400, 'image/png') });
  await tool(page, 'Hide an area');
  const box = (await page.locator('.image').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.up();
  await tool(page, 'Crop');
  expect((await look(page, (await save(page)).bytes, [0.25, 0.25])).at[0].slice(0, 3)).toEqual([0, 0, 0]);
});

test('offers three setups, starting with AVIF', async ({ editor: page }) => {
  const setup = (name: string) => page.getByRole('button', { name, exact: true });
  await open(page, { name: 'photo.png', buffer: await picture(page, 400, 300, 'image/png') });
  await expect(setup('AVIF')).toHaveAttribute('aria-pressed', 'true');
  for (const [name, format] of [['AVIF', 'avif'], ['WebP', 'webp'], ['JPG', 'jpeg']]) {
    await setup(name).click();
    await compress(page);
    expect(detectFormat((await save(page)).bytes)).toBe(format);
  }
  await page.getByLabel('Quality', { exact: true }).fill('40');
  await expect(page.getByText('Your own settings.')).toBeVisible();
  await expect(setup('JPG')).toHaveAttribute('aria-pressed', 'false');
});

test('takes back try-outs first, then applied changes', async ({ editor: page }) => {
  await open(page, { name: 'photo.png', buffer: await picture(page, 400, 200, 'image/png') });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await page.getByRole('button', { name: 'Flip across' }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); // the flip
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 200, h: 400 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); // the turn
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
});

test('keeps what is being tried when another tool or file is chosen, as one step to undo', async ({ editor: page }) => {
  const buffer = await picture(page, 300, 200, 'image/png'), undo = page.getByRole('button', { name: 'Undo', exact: true });
  await open(page, { name: 'one.png', buffer }, { name: 'two.png', buffer });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await tool(page, 'Looks');
  await expect(page.locator('.document')).toContainText('200 × 300 px, edited');
  await page.getByRole('button', { name: 'Grayscale' }).click();
  await page.getByLabel('Open files').getByRole('button', { name: /^two/ }).click();
  await expect(page.locator('.document')).toContainText('300 × 200 px');
  await expect(page.locator('.document')).not.toContainText('edited'); // only the first one changed
  await page.getByLabel('Open files').getByRole('button', { name: /^one/ }).click();
  await expect(page.getByRole('button', { name: 'Grayscale' })).toHaveAttribute('aria-pressed', 'true');
  await undo.click();
  await undo.click();
  await expect(page.locator('.document')).toContainText('300 × 200 px');
});

test('saves what is being tried, and redoes it after undo', async ({ editor: page }) => {
  await open(page, { name: 'one.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Redo' }).click();
  expect(await look(page, (await save(page)).bytes)).toMatchObject({ w: 200, h: 300 });
});

test('asks before closing a file with work that was not saved', async ({ editor: page }) => {
  const asked: string[] = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await open(page, { name: 'one.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await page.getByRole('button', { name: 'Close one.png' }).click();
  expect(asked).toEqual(['Close one.png without saving?']);
  await save(page);
  await page.getByRole('button', { name: 'Close one.png' }).click();
  await expect(page.getByRole('heading', { name: 'Open an image to start' })).toBeVisible();
  expect(asked).toHaveLength(1);
});

test('a change is part of the file at once, and changing it back leaves nothing to save', async ({ editor: page }) => {
  await open(page, { name: 'one.png', buffer: await picture(page, 300, 200, 'image/png') });
  await tool(page, 'Rotate and flip');
  await page.getByRole('button', { name: 'Turn right' }).click();
  await expect(page.locator('.document')).toContainText('200 × 300 px, edited');
  await expect(page.locator('.tools').getByRole('button', { name: 'Rotate and flip in use' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Apply|Discard)/ })).toHaveCount(0);
  await page.locator('#options').getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.locator('.document')).toContainText('300 × 200 px');
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.document')).toContainText('200 × 300 px, edited');
});

test('does the same to the other open files only when asked', async ({ editor: page }) => {
  const buffer = await picture(page, 300, 200, 'image/png'), all = page.getByRole('button', { name: 'Apply to all 2' });
  await open(page, { name: 'one.png', buffer }, { name: 'two.png', buffer });
  await tool(page, 'Looks');
  await expect(all).toBeDisabled();
  await page.getByRole('button', { name: 'Grayscale' }).click();
  await all.click();
  await expect(page.getByLabel('Open files').getByRole('button', { name: /^two\.png.*edited/ })).toBeVisible();
});
