import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, open, test, tool } from './helpers';

const art = Buffer.from(`<?xml version="1.0"?><!-- drawn somewhere -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="100" onload="alert(1)">
  <script>alert(2)</script>
  <style>@import url("http://outside.test/a.css"); .b { fill: #0000ff }</style>
  <image xlink:href="http://outside.test/pixel.png" width="1" height="1"/>
  <a href="javascript:alert(3)"><rect width="100" height="100" fill="red"/></a>
  <rect class="b" x="100" width="100" height="100"/>
</svg>`);
const saveSvg = async (page: Page) => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save SVG' }).click()]);
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
};
/** Parsed and drawn by the browser, which shares nothing with the code that wrote it. */
const inspect = (page: Page, text: string) => page.evaluate(async (text) => {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), all = [...doc.querySelectorAll('*')];
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  return {
    broken: !!doc.querySelector('parsererror'), scripts: doc.getElementsByTagName('script').length,
    handlers: all.flatMap((e) => e.getAttributeNames().filter((n) => n.startsWith('on'))).length,
    w: img.naturalWidth, h: img.naturalHeight, left: [...x.getImageData(c.width * 0.25, c.height / 2, 1, 1).data], right: [...x.getImageData(c.width * 0.75, c.height / 2, 1, 1).data],
  };
}, text);

test('cleans, recolors and resizes an SVG, and saves it as SVG', async ({ editor: page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (/outside\.test/.test(r.url())) outside.push(r.url()); });
  await open(page, { name: 'art.svg', buffer: art });
  await tool(page, 'Edit SVG');
  await expect(page.getByRole('img', { name: 'The SVG as it will be saved' })).toBeVisible();
  await expect(page.locator('#options').getByRole('status')).toContainText('Removed');
  await page.getByLabel('Change #ff0000').fill('#00ff00');
  await page.getByLabel('Width').fill('400');
  await page.getByLabel('Width').blur();
  await expect(page.getByLabel('Height')).toHaveValue('200');
  const saved = await saveSvg(page);
  expect(saved.name).toBe('art-edited.svg');
  expect(saved.text).not.toMatch(/outside\.test|javascript|alert|<!--|onload/);
  expect(await inspect(page, saved.text)).toEqual({ broken: false, scripts: 0, handlers: 0, w: 400, h: 200, left: [0, 255, 0, 255], right: [0, 0, 255, 255] });
  await page.getByRole('button', { name: 'Undo changes' }).click();
  await expect.poll(async () => (await saveSvg(page)).text).toContain('width="200"');
  expect(outside).toEqual([]);
  await page.screenshot({ path: 'test-results/shots/svg-light.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'test-results/shots/svg-dark.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/shots/svg-phone.png' });
});

test('says when a file is not SVG or cannot be read', async ({ editor: page }) => {
  await open(page, { name: 'odd.svg', buffer: Buffer.from('<!DOCTYPE svg [<!ENTITY n "10">]><svg xmlns="http://www.w3.org/2000/svg" width="&n;" height="10"><rect width="5" height="5"/></svg>') });
  await tool(page, 'Edit SVG');
  await expect(page.getByRole('alert')).toContainText('definitions of its own');
});
