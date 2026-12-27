import type { Page } from '@playwright/test';
import { apply, compress, expect, open, picture, test, tool } from './helpers';
import { openVideo } from './video-helpers';

const box = async (page: Page) => (await page.getByLabel(/^Preview of/).boundingBox())!;
const at = async (page: Page, u: number, v: number) => { const b = await box(page); return [b.x + u * b.width, b.y + v * b.height] as const; };
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
}
async function start(page: Page) {
  await open(page, { name: 'a.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Text');
  await page.getByRole('button', { name: 'Add text' }).click();
}
const text = (page: Page) => page.getByRole('button', { name: /^Text “/ });
const handle = (page: Page) => page.getByRole('button', { name: /^Resize/ }).nth(2); // bottom right
const middle = async (page: Page) => { const b = (await text(page).first().boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };

test('selects a text, nudges, duplicates, deselects and removes it', async ({ editor: page }) => {
  await start(page);
  await expect(handle(page)).toBeVisible();
  const [x, y] = await middle(page);
  await page.mouse.click(...await at(page, 0.1, 0.1));
  await expect(handle(page)).toHaveCount(0);
  await page.mouse.click(x, y);
  await expect(handle(page)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  const [x1, y1] = await middle(page);
  expect(Math.round(x1 - x)).toBe(1);
  expect(Math.round(y1 - y)).toBe(10);
  await page.keyboard.press('ControlOrMeta+d');
  await expect(text(page)).toHaveCount(2);
  await page.keyboard.press('Delete');
  await expect(text(page)).toHaveCount(1);
  await page.mouse.click(x1, y1);
  await page.keyboard.press('Escape');
  await expect(handle(page)).toHaveCount(0);
  await page.keyboard.press('Delete');
  await expect(text(page)).toHaveCount(1);
});

test('resizes and turns a text by its handles, and copies it with Alt-drag', async ({ editor: page }) => {
  await start(page);
  const size = page.getByLabel('Size value'), angle = page.getByLabel('Angle value');
  const [x, y] = await middle(page), corner = (await handle(page).boundingBox())!;
  const from = [corner.x + corner.width / 2, corner.y + corner.height / 2] as const;
  await drag(page, from, [x + (from[0] - x) * 2, y + (from[1] - y) * 2]);
  await expect.poll(async () => Number(await size.inputValue())).toBeCloseTo(20, 0);
  const turn = (await page.getByRole('button', { name: /^Turn/ }).boundingBox())!;
  await page.keyboard.down('Shift');
  await drag(page, [turn.x + turn.width / 2, turn.y + turn.height / 2], [x + 200, y - 8]);
  await page.keyboard.up('Shift');
  await expect(angle).toHaveValue('90');
  await page.keyboard.down('Alt');
  await drag(page, [x, y], [x, y + 120]);
  await page.keyboard.up('Alt');
  await expect(text(page)).toHaveCount(2);
  expect(Math.round((await middle(page))[1])).toBe(Math.round(y));
});

test('shows the middle line while snapping', async ({ editor: page }) => {
  await start(page);
  const [x, y] = await middle(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 1, y + 90, { steps: 4 });
  await expect(page.locator('.guide')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('.guide')).toHaveCount(0);
});

test('types in a text on the picture, and drops it when emptied', async ({ editor: page }) => {
  await start(page);
  await page.mouse.dblclick(...await middle(page));
  const field = page.getByRole('textbox', { name: 'Type the text' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Sale today');
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue('Sale today');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await page.mouse.dblclick(...await middle(page));
  await page.keyboard.press('Backspace');
  await page.mouse.click(...await at(page, 0.1, 0.1));
  await expect(text(page)).toHaveCount(0);
});

test('opens the tool of what is clicked, and reaches it with Tab', async ({ editor: page }) => {
  await start(page);
  await apply(page);
  const [x, y] = await middle(page);
  await tool(page, 'Adjust color');
  await page.mouse.click(x, y);
  await expect(page.getByRole('heading', { level: 2, name: 'Text' })).toBeVisible();
  await expect(handle(page)).toBeVisible();
  await tool(page, 'Adjust color');
  await text(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 2, name: 'Text' })).toBeVisible();
});

test('leaves a drawn shape selected, and picks up a mark with a pen in hand', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Draw and annotate');
  await drag(page, await at(page, 0.2, 0.3), await at(page, 0.6, 0.3));
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^End 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  await page.mouse.click(...await at(page, 0.4, 0.3));
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Backspace');
  await expect(page.getByRole('button', { name: 'Arrow', exact: true })).toHaveCount(1);
  await expect(page.locator('.stage path.hit')).toHaveCount(0);
});

test('adds a covered area and a drawing with the keyboard alone', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Hide an area');
  await page.getByRole('application', { name: /^Picture/ }).focus();
  await page.keyboard.press('Enter');
  const area = page.getByRole('button', { name: 'Covered area 1' }), before = (await area.boundingBox())!;
  await page.keyboard.press('Shift+ArrowRight');
  expect(Math.round((await area.boundingBox())!.x - before.x)).toBe(10);
  await page.getByRole('button', { name: /^Corner 3/ }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect(Math.round((await area.boundingBox())!.width - before.width)).toBeGreaterThanOrEqual(9);
});

test('zooms the picture with the keys of other editors, and pans with Space', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 2000, 1500, 'image/png') });
  const fit = (await box(page)).width;
  await page.keyboard.press('ControlOrMeta+=');
  expect((await box(page)).width).toBeCloseTo(fit * 1.5, 0);
  await page.keyboard.press('ControlOrMeta+1');
  expect((await box(page)).width).toBeCloseTo(2000, 0);
  await page.keyboard.press('ControlOrMeta+-');
  expect((await box(page)).width).toBeCloseTo(2000 / 1.5, 0);
  await page.keyboard.press('ControlOrMeta+0');
  expect((await box(page)).width).toBeCloseTo(fit, 0);
  await tool(page, 'Hide an area');
  const before = await box(page), stage = (await page.locator('.stage').boundingBox())!;
  await page.getByRole('application', { name: /^Picture/ }).focus();
  await page.keyboard.down(' ');
  await drag(page, [stage.x + 200, stage.y + 200], [stage.x + 260, stage.y + 200]);
  await page.keyboard.up(' ');
  expect((await box(page)).x - before.x).toBeCloseTo(60, 0);
  await expect(page.getByRole('button', { name: /^Covered area/ })).toHaveCount(0);
});

test('applies a crop with Enter or a double click, cancels with Escape and keeps the shape with Shift', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 800, 600, 'image/png') });
  await tool(page, 'Crop');
  const area = page.getByRole('application', { name: /^Crop area/ }), width = page.getByLabel('Width'), height = page.getByLabel('Height');
  const pull = async () => {
    const b = (await area.boundingBox())!;
    await drag(page, [b.x + b.width, b.y + b.height], [b.x + b.width / 2, b.y + b.height - 10]);
  };
  await page.keyboard.down('Shift');
  await pull();
  await page.keyboard.up('Shift');
  expect(Number(await width.inputValue()) / Number(await height.inputValue())).toBeCloseTo(4 / 3, 1);
  await page.keyboard.press('Escape');
  await expect(width).toHaveValue('800');
  await pull();
  await area.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
  expect(Number(await width.inputValue())).toBeLessThan(500);
  await pull();
  await area.dblclick();
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
  expect(Number(await width.inputValue())).toBeLessThan(300);
});

test('plays on a click, and steps, splits and leaves parts out with the keys of video editors', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov'); // 4 seconds
  const position = page.getByRole('slider', { name: 'Position' }), now = async () => Number(await position.getAttribute('aria-valuenow'));
  await page.locator('.stage .image').click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.locator('.stage .image').click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await tool(page, 'Cut and split');
  await page.locator('.strip').click(); // the middle
  const half = await now();
  await page.locator('body').press('ArrowRight');
  expect(await now() - half).toBeCloseTo(1 / 30, 2);
  await page.keyboard.press('j');
  expect(half - await now()).toBeCloseTo(1, 1);
  await page.keyboard.press('s');
  await expect(page.getByRole('checkbox', { name: /^Keep part/ })).toHaveCount(2);
  await page.keyboard.press('l');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.keyboard.press('k');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const strip = (await page.locator('.strip').boundingBox())!;
  await page.mouse.click(strip.x + strip.width * 0.8, strip.y + strip.height / 2);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('checkbox', { name: /^Keep part/ })).toHaveCount(3);
  await page.mouse.click(strip.x + strip.width * 0.9, strip.y + strip.height / 2);
  await page.keyboard.press('Delete');
  await expect(page.getByRole('checkbox', { name: 'Keep part 3' })).not.toBeChecked();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('checkbox', { name: 'Keep part 3' })).toBeChecked();
});

test('removes, undoes and lets go of collage pictures with the keyboard', async ({ editor: page }) => {
  await open(page, { name: 'a.png', buffer: await picture(page, 400, 300, 'image/png') }, { name: 'b.png', buffer: await picture(page, 300, 400, 'image/png') });
  await tool(page, 'Collage');
  await expect(page.locator('[data-ready="true"]')).toBeVisible();
  const a = page.getByRole('button', { name: 'Move a.png' }), turn = page.locator('.handle.turn');
  await a.click();
  await expect(turn).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(turn).toHaveCount(0);
  await a.click();
  await page.keyboard.press('Delete');
  await expect(a).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'a.png' })).not.toBeChecked();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(a).toBeVisible();
  await a.click();
  const dot = (await turn.boundingBox())!, piece = (await a.boundingBox())!;
  await page.keyboard.down('Shift');
  await drag(page, [dot.x + 10, dot.y + 10], [piece.x + piece.width / 2 + 200, piece.y + piece.height / 2 - 8]);
  await page.keyboard.up('Shift');
  await expect(page.getByRole('slider', { name: 'Angle' })).toHaveValue('90');
});

test('works by touch: holds for the original, splits the view and resizes a text', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), page = await context.newPage();
  await page.goto('/');
  await start(page);
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const see = (await page.getByRole('button', { name: 'See original' }).boundingBox())!;
  await touch('touchStart', see.x + 10, see.y + 10);
  await expect(page.locator('.original')).toBeVisible();
  await touch('touchEnd');
  await expect(page.locator('.original')).toHaveCount(0);
  await page.getByRole('button', { name: 'Split view' }).tap();
  await expect(page.getByRole('slider', { name: 'Before and after position' })).toBeVisible();
  await page.getByRole('button', { name: 'Split view' }).tap();
  const y = (await middle(page))[1], corner = (await handle(page).boundingBox())!;
  // Well outside the dot itself.
  const from = [corner.x + corner.width / 2 + 16, corner.y + corner.height / 2 + 16] as const, size = page.getByLabel('Size value'), was = Number(await size.inputValue());
  await touch('touchStart', ...from);
  for (let i = 1; i <= 5; i++) await touch('touchMove', from[0] + i * 6, from[1] + i * 3);
  await touch('touchEnd');
  await expect.poll(async () => Number(await size.inputValue())).toBeGreaterThan(was);
  const before = (await middle(page))[0];
  await touch('touchStart', before, y);
  for (let i = 1; i <= 5; i++) await touch('touchMove', before + i * 6, y);
  await touch('touchEnd');
  await expect.poll(async () => (await middle(page))[0] - before).toBeGreaterThan(20);
  await context.close();
});

test('a picture dropped while Picture on top is open lands on the image, and otherwise opens', async ({ editor: page }) => {
  await open(page, { name: 'one.png', buffer: await picture(page, 300, 200, 'image/png') });
  const bytes = [...await picture(page, 40, 40, 'image/png')];
  const drop = () => page.evaluate((bytes) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'logo.png', { type: 'image/png' })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, bytes);
  await tool(page, 'Picture on top');
  await drop();
  await expect(page.getByRole('button', { name: 'Picture logo.png' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Photos 1' })).toBeVisible();
  await tool(page, 'Crop');
  await drop();
  await expect(page.getByRole('tab', { name: 'Photos 2' })).toBeVisible();
});

test('Cmd or Ctrl with S saves in the format on screen, also after compressing in another', async ({ editor: page }) => {
  await open(page, { name: 'one.png', buffer: await picture(page, 300, 200, 'image/png') });
  await compress(page, 'webp');
  await page.getByLabel('Format').selectOption('jpeg');
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')]);
  expect(d.suggestedFilename()).toBe('one.jpg');
});
