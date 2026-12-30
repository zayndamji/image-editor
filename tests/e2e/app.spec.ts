import { convertSmaller, expect, open, picture, test, tool } from './helpers';
import { fixture } from './video-helpers';

test('chooses light or dark, and remembers it', async ({ editor: page }) => {
  const back = () => page.evaluate(() => getComputedStyle(document.querySelector('header')!).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  const light = await back();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Dark', { exact: true }).check();
  expect(await back()).not.toBe(light);
  await page.reload();
  expect(await back()).not.toBe(light);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('As the device').check();
  expect(await back()).toBe(light);
});

test('forgets settings when asked to, and keeps nothing from then on', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 300, 200) });
  await convertSmaller(page, 'webp');
  expect(await page.evaluate(() => localStorage.getItem('compress'))).toContain('webp');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Remember my formats, qualities and colors').uncheck();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['forget']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await tool(page, 'Convert');
  await page.getByRole('combobox', { name: 'Format' }).selectOption('png');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['forget']);
});

test('lists its keys on a question mark, and Escape closes the list', async ({ editor: page }) => {
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Search or type a command')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('copies the picture with its edits', async ({ editor: page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, { name: 'a.jpg', buffer: await picture(page, 300, 200) });
  await tool(page, 'Resize');
  await page.getByLabel('Resize by').selectOption('width');
  await page.getByLabel('Pixels').fill('150');
  await page.getByLabel('Pixels').blur();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const size = await page.evaluate(async () => { const [i] = await navigator.clipboard.read(), b = await createImageBitmap(await i.getType('image/png')); return [b.width, b.height]; });
  expect(size).toEqual([150, 100]);
});

test('opens what other apps share, without keeping it', async ({ editor: page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // from now on the service worker answers
  const { buffer } = await fixture('clip.webm');
  // The system posts the files from outside, as this other page does. Our own page may not send forms at all.
  const outside = await context.newPage();
  await outside.evaluate(({ bytes, to }) => {
    const form = document.createElement('form'), input = document.createElement('input'), list = new DataTransfer();
    form.method = 'post'; form.enctype = 'multipart/form-data'; form.action = to;
    input.type = 'file'; input.name = 'files'; list.items.add(new File([new Uint8Array(bytes)], 'clip.webm', { type: 'video/webm' })); input.files = list.files;
    form.append(input); document.body.append(form);
    form.submit();
  }, { bytes: [...buffer], to: new URL('share', page.url()).href });
  await outside.waitForURL(/\/$/);
  await expect(outside.getByRole('tab', { name: 'Video 1' })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  expect(await outside.evaluate(async () => { const urls: string[] = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) urls.push(r.url); return urls.filter((u) => /share|clip/.test(u)); })).toEqual([]);
});

test('opens files from the Open with menu of the system', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'launchQueue', { value: { setConsumer: (use: unknown) => { (window as unknown as { use: unknown }).use = use; } } }); });
  await page.goto('/');
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(40, 30);
    c.getContext('2d')!.fillRect(0, 0, 40, 30);
    const file = new File([await c.convertToBlob()], 'opened.png');
    (window as unknown as { use: (l: unknown) => void }).use({ files: [{ getFile: async () => file }] });
  });
  await expect(page.getByRole('button', { name: /^opened\.png/ })).toBeVisible();
});

test('a file sent by the system opens in its own tab, also while a ZIP is on screen', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'launchQueue', { value: { setConsumer: (use: unknown) => { (window as unknown as { use: unknown }).use = use; } } }); });
  await page.goto('/');
  await page.getByRole('tab', { name: 'ZIP' }).click();
  await page.getByRole('button', { name: 'Coast trip' }).click();
  await expect(page.locator('.foot')).toContainText('5 files');
  await page.evaluate(() => (window as unknown as { use: (l: unknown) => void }).use({ files: [{ getFile: async () => new File(['hello'], 'note.txt') }] }));
  await expect(page.getByRole('tab', { name: 'Text 1' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'ZIP 1' }).click();
  await expect(page.locator('.foot')).toContainText('5 files');
});
