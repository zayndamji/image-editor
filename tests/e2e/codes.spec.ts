import { readFileSync } from 'node:fs';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import type { Page } from '@playwright/test';
import { expect, open, picture, save, test, tool } from './helpers';

test.beforeAll(async () => {
  const b = readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm');
  await prepareZXingModule({ overrides: { wasmBinary: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }, fireImmediately: true });
});

/** Reads a saved PNG outside the app: the page only hands over its pixels. */
async function decode(page: Page, bytes: Buffer, type = 'image/png') {
  const { data, width, height, full } = await page.evaluate(async ({ bytes, type }) => {
    let source: ImageBitmapSource = new Blob([new Uint8Array(bytes)], { type });
    if (type === 'image/svg+xml') {
      const img = new Image();
      img.src = `data:${type};charset=utf-8,${encodeURIComponent(new TextDecoder().decode(new Uint8Array(bytes)))}`;
      await img.decode();
      source = img;
    }
    // Half size is plenty to read, and far quicker to hand over.
    const b = await createImageBitmap(source), c = new OffscreenCanvas(b.width / 2, b.height / 2), x = c.getContext('2d')!;
    x.drawImage(b, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height);
    return { data: Array.from(d.data), width: c.width, height: c.height, full: b.width };
  }, { bytes: [...bytes], type });
  const found = await readBarcodes({ data: new Uint8ClampedArray(data), width, height, colorSpace: 'srgb' } as ImageData, { tryHarder: true });
  return { width: full, found: found.map((f) => [f.format, f.text]) };
}

test('makes a QR code and saves it as PNG and SVG', async ({ editor: page }) => {
  await tool(page, 'QR code and barcode');
  await expect(page.getByRole('button', { name: 'Save PNG' })).toBeDisabled();
  await page.getByLabel('Text', { exact: true }).fill('Hello from the editor, ünïcode 日本');
  await expect(page.getByRole('img', { name: 'The code to save' })).toBeVisible();
  const png = await save(page, 'Save PNG');
  expect(png.name).toBe('qr-code.png');
  const read = await decode(page, png.bytes);
  expect(read.found).toEqual([['QRCode', 'Hello from the editor, ünïcode 日本']]);
  expect(read.width).toBeGreaterThan(700);
  expect(read.width).toBeLessThanOrEqual(800);
  const svg = await save(page, 'Save SVG');
  expect(svg.name).toBe('qr-code.svg');
  expect((await decode(page, svg.bytes, 'image/svg+xml')).found).toEqual(read.found);
});

test('makes Wi-Fi, contact and barcodes, and warns about colors', async ({ editor: page }) => {
  await tool(page, 'QR code and barcode');
  await page.getByLabel('Holds').selectOption('wifi');
  await page.getByLabel('Network name').fill('Home;net');
  await page.getByLabel('Password').fill('secret');
  expect((await decode(page, (await save(page, 'Save PNG')).bytes)).found).toEqual([['QRCode', 'WIFI:T:WPA;S:Home\\;net;P:secret;;']]);
  await page.getByLabel('Holds').selectOption('contact');
  await page.getByLabel('Name').fill('Ada Lovelace');
  expect((await decode(page, (await save(page, 'Save PNG')).bytes)).found[0][1]).toContain('FN:Ada Lovelace');
  await page.getByLabel('Holds').selectOption('ean13');
  await page.getByLabel('12 or 13 digits').fill('4006381333932');
  await expect(page.getByRole('alert')).toContainText('check digit');
  await page.getByLabel('12 or 13 digits').fill('400638133393');
  const ean = await save(page, 'Save PNG');
  expect(ean.name).toBe('barcode.png');
  expect((await decode(page, ean.bytes)).found).toEqual([['EAN13', '4006381333931']]);
  await expect(page.getByText(/too alike/)).toHaveCount(0);
  await page.getByLabel('Code color').fill('#dddddd');
  await expect(page.getByText(/too alike/)).toBeVisible();
});

test('reads a code from a photo and only shows it as text', async ({ editor: page }) => {
  const requests: string[] = [];
  await tool(page, 'QR code and barcode');
  await page.getByLabel('Holds').selectOption('link');
  await page.getByLabel('Address').fill('https://example.org/never-open-this');
  await page.getByRole('button', { name: 'Open as image' }).click();
  await expect(page.getByRole('button', { name: 'Close qr-code.png' })).toBeVisible();
  page.on('request', (r) => requests.push(r.url()));
  await tool(page, 'QR code and barcode');
  await page.getByRole('button', { name: 'Read a code' }).click();
  await page.getByRole('button', { name: 'Read codes in this image' }).click();
  await expect(page.getByRole('textbox', { name: 'QR code' })).toHaveValue('https://example.org/never-open-this');
  await expect(page.getByRole('link')).toHaveCount(1); // only the skip link
  expect(requests.filter((u) => u.includes('example.org'))).toEqual([]);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://example.org/never-open-this');
  await expect.poll(() => page.workers().length).toBeLessThanOrEqual(1);
});

test('says when a photo has no code, and finds the tool by common words', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 600, 400) });
  await page.keyboard.press('/');
  await page.getByRole('combobox', { name: 'Search or type a command' }).fill('scan a code');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Read a code' }).click();
  await page.getByRole('button', { name: 'Read codes in this image' }).click();
  await expect(page.getByText('No QR code or barcode was found.')).toBeVisible();
});

test('fits a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await tool(page, 'QR code and barcode');
  await page.getByLabel('Text', { exact: true }).fill('phone');
  await expect(page.getByRole('img', { name: 'The code to save' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/shots/codes-phone.png' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: 'test-results/shots/codes-light.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'test-results/shots/codes-dark.png' });
});
