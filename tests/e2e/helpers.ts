import { readFile } from 'node:fs/promises';
import { pdfTools, soundTools, textTools, zipTools } from '../../src/ui/catalog';
import type { Tab } from '../../src/ui/tabs.svelte';
import { toolsFor } from '../../src/ui/tools';
import { test as base, expect, type Page } from '@playwright/test';

export const test = base.extend<{ editor: Page }>({
  editor: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('dialog', (d) => void d.accept()); // closing work that isn't saved asks first
    await page.goto('/');
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** Draws a detailed test picture in the page. The left half is red, so tests can tell sides apart. */
export async function picture(page: Page, w: number, h: number, type = 'image/jpeg', clear = false) {
  const bytes = await page.evaluate(async ({ w, h, type, clear }) => {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d')!;
    if (!clear) {
      const g = x.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#2b6'); g.addColorStop(1, '#25c');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) {
        const v = Math.sin(i * 12.9898) * 43758.5453, r = v - Math.floor(v), s = Math.sin(i * 78.233) * 43758.5453, q = s - Math.floor(s);
        x.fillStyle = `hsl(${i % 360} 50% ${30 + r * 40}%)`; x.fillRect(r * w, q * h, 14, 9);
      }
    }
    x.fillStyle = '#d00'; x.fillRect(0, 0, w / 2, h);
    const b = await c.convertToBlob({ type, quality: 0.98 });
    return [...new Uint8Array(await b.arrayBuffer())];
  }, { w, h, type, clear });
  return Buffer.from(bytes);
}

export async function open(page: Page, ...files: { name: string; buffer: Buffer }[]) {
  await page.locator('input[type=file]').first().setInputFiles(files.map((f) => ({ mimeType: '', ...f })));
  await done(page);
}
export async function done(page: Page) {
  await expect(page.getByText(/^(Working|Opening)…/)).toHaveCount(0, { timeout: 45_000 });
}
/** Does what the open tool changed to all open files. For the one on screen, a change needs nothing more. */
export async function applyToAll(page: Page) { await page.getByRole('button', { name: /^Apply to all/ }).click(); }
/** Opens Compress and chooses to make the file smaller. */
export async function smaller(page: Page) { await tool(page, 'Compress'); await page.getByLabel('Smaller, by quality').check(); }
/** Opens Convert and chooses a kind of file. */
export async function convert(page: Page, format: string) { await tool(page, 'Convert'); await page.getByLabel('Format').selectOption(format); }
/** Chooses a kind of file, and to make it small, which leaves Compress open. Some kinds have nothing to compress. */
export async function convertSmaller(page: Page, format: string) {
  await convert(page, format);
  const video = await page.getByRole('tab', { name: /^Video/, selected: true }).count();
  if (!(video ? ['gif', 'webp'] : ['bmp', 'tiff', 'ico']).includes(format)) await smaller(page);
}
/** Makes the file with the options on screen, to see its size before saving. */
export const result = (page: Page) => page.getByRole('button', { name: 'See the result', exact: true }).click();
export async function compress(page: Page, format?: string) {
  if (format) await convertSmaller(page, format);
  else if (!(await page.getByRole('button', { name: 'See the result', exact: true }).count())) await smaller(page);
  await result(page); // only the file on screen
  await done(page);
}
/** Goes to a tool the way a person does: beside the file if it is a usual one, or else in the list of all tools. */
export async function tool(page: Page, name: string) {
  const tab = (await page.getByRole('tab', { selected: true }).getAttribute('id'))!.slice(4) as Tab;
  const tools = { photo: toolsFor('photo'), video: toolsFor('video'), audio: soundTools, text: textTools, pdf: pdfTools, zip: zipTools }[tab];
  const { id } = tools.find((t) => t.name === name) ?? tools.find((t) => t.name.includes(name))!, nav = page.getByRole('navigation', { name: 'Tools' });
  const near = nav.locator(`.rail [data-tool="${id}"]`);
  if (await near.count() && !(await nav.locator('.tools').count())) return near.click();
  if (!(await nav.locator('.tools').count())) await page.getByRole('button', { name: /^(All tools|See all \d+ tools)/ }).click();
  await nav.locator(`.tools [data-tool="${id}"]`).click();
}

export async function save(page: Page, button = 'Save') {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button, exact: button === 'Save' }).click()]);
  return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) };
}

/** Size of a saved image and its colour at points given as fractions. */
export async function look(page: Page, bytes: Buffer, ...points: [number, number][]) {
  return page.evaluate(async ({ bytes, points }) => {
    const b = await createImageBitmap(new Blob([new Uint8Array(bytes)])), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d')!;
    x.drawImage(b, 0, 0);
    return { w: b.width, h: b.height, at: points.map(([u, v]) => [...x.getImageData(Math.min(b.width - 1, u * b.width), Math.min(b.height - 1, v * b.height), 1, 1).data]) };
  }, { bytes: [...bytes], points });
}

/** Drags over the preview, through points given as fractions of it. */
export async function drag(page: Page, ...points: [number, number][]) {
  const box = (await page.getByLabel(/^Preview of/).boundingBox())!, at = ([x, y]: [number, number]) => [box.x + x * box.width, box.y + y * box.height] as const;
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...at(p), { steps: 4 });
  await page.mouse.up();
}
