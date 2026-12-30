import type { Page } from '@playwright/test';
import { done, expect, open, picture, smaller, test as base, tool } from './helpers';
import { openPdfs, pages, pdfTab, textPdf } from './pdf-helpers';
import { fixture, openVideo } from './video-helpers';

/** Counts what a page keeps: links to files, workers, sound outputs, and the files themselves. */
const test = base.extend<{ counted: void }>({
  counted: [async ({ page }, use) => {
    await page.addInitScript(() => {
      const w = window as unknown as { kept: { links: Map<string, unknown>; workers: Set<unknown>; contexts: Set<unknown>; files: WeakRef<object>[] } };
      w.kept = { links: new Map(), workers: new Set(), contexts: new Set(), files: [] };
      const { kept } = w, make = URL.createObjectURL, drop = URL.revokeObjectURL, slice = Blob.prototype.slice, seen = new WeakSet<object>();
      const note = (b: object) => { if (!seen.has(b)) { seen.add(b); kept.files.push(new WeakRef(b)); } };
      URL.createObjectURL = (b) => { const url = make.call(URL, b); if ((b as Blob).type !== 'text/javascript;charset=utf-8') { kept.links.set(url, 1); note(b); } return url; };
      URL.revokeObjectURL = (url) => { kept.links.delete(url); drop.call(URL, url); };
      Blob.prototype.slice = function (...a) { note(this); return slice.apply(this, a); };
      window.Worker = class extends Worker { constructor(...a: ConstructorParameters<typeof Worker>) { super(...a); kept.workers.add(this); } terminate() { kept.workers.delete(this); super.terminate(); } };
      window.AudioContext = class extends AudioContext { constructor(...a: ConstructorParameters<typeof AudioContext>) { super(...a); kept.contexts.add(this); } close() { kept.contexts.delete(this); return super.close(); } };
    });
    await use();
  }, { auto: true }],
});
const kept = async (page: Page) => {
  await page.requestGC();
  return page.evaluate(() => {
    const { links, workers, contexts, files } = (window as unknown as { kept: { links: Map<string, unknown>; workers: Set<unknown>; contexts: Set<unknown>; files: WeakRef<object>[] } }).kept;
    return { links: [...links.keys()].length, workers: workers.size, contexts: contexts.size, files: files.filter((f) => f.deref()).length, left: files.map((f) => f.deref() as File | undefined).filter(Boolean).map((f) => `${f!.name ?? ''} ${f!.type} ${f!.size}`).join() };
  });
};
const nothing = { links: 0, workers: 0, contexts: 0, files: 0, left: '' };
const compress = async (page: Page) => {
  const see = page.getByRole('button', { name: 'See the result', exact: true });
  if (!(await see.count())) await smaller(page);
  await see.click();
  await expect(page.locator('.document')).toContainText(/smaller|larger|kept/, { timeout: 25_000 });
};

test('a closed photo leaves nothing behind', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 900, 600) });
  await tool(page, 'Picture on top');
  await expect(page.getByText('Add a picture')).toBeVisible(); // `evaluate` below doesn't wait for it
  // Playwright would hold on to the file input, and with it everything around it.
  await page.evaluate(async () => {
    const list = new DataTransfer(), input = document.querySelector<HTMLInputElement>('.options input[type=file]')!;
    const c = new OffscreenCanvas(60, 60);
    c.getContext('2d')!.fillRect(0, 0, 60, 60);
    list.items.add(new File([await c.convertToBlob()], 'logo.png'));
    input.files = list.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByText('logo.png')).toBeVisible();
  await tool(page, 'Compress');
  await smaller(page);
  await compress(page);
  expect((await kept(page)).links).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Close a.jpg' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('a closed video leaves nothing behind', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Filters');
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  await tool(page, 'Sound');
  await page.getByLabel('Volume value').fill('6');
  await page.getByLabel('Volume value').blur();
  await tool(page, 'Music and voice');
  await page.evaluate(() => { // one second of silence, as a WAV
    const b = new DataView(new ArrayBuffer(16_044)), list = new DataTransfer(), input = document.querySelector<HTMLInputElement>('.options input[type=file]')!;
    const word = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
    word(0, 'RIFF'); b.setUint32(4, 16_036, true); word(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, 8000, true); b.setUint32(28, 16_000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); word(36, 'data'); b.setUint32(40, 16_000, true);
    list.items.add(new File([b], 'music.wav'));
    input.files = list.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByText('music.wav')).toBeVisible();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(async () => (await kept(page)).contexts).toBe(2); // the video's own sound, and the music
  await tool(page, 'Compress');
  await smaller(page);
  await compress(page);
  await page.getByRole('button', { name: 'Close phone.mov' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('a closed older video leaves nothing behind', async ({ editor: page }) => {
  await openVideo(page, 'old-divx.avi');
  await page.getByRole('button', { name: 'Close old-divx.mp4' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('a closed sound leaves nothing behind', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Sound');
  await page.getByRole('button', { name: 'Open the sound in Audio' }).click();
  await expect(page.locator('.document')).toContainText('0:04');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await kept(page)).contexts).toBe(1);
  await page.getByRole('button', { name: /^Close phone/ }).click();
  await page.getByRole('tab', { name: /Video/ }).click();
  await page.getByRole('button', { name: 'Close phone.mov' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('a closed ZIP leaves nothing behind', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'ZIP' }).click();
  await page.getByRole('button', { name: 'Coast trip' }).click();
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  await page.getByRole('button', { name: 'Succulent.jpg', exact: true }).click();
  await expect(page.getByRole('dialog').locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await tool(page, 'Clean up');
  await page.getByRole('button', { name: 'Remove it' }).click();
  await page.getByRole('button', { name: 'Close coast-trip.zip' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('undo still works for the other images after one is closed, without empty steps', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 300, 200) }, { name: 'b.jpg', buffer: await picture(page, 320, 200) });
  await tool(page, 'Filters');
  await page.getByRole('button', { name: 'Sepia', exact: true }).click();
  await page.getByRole('button', { name: /^b\.jpg/ }).click();
  await page.getByRole('button', { name: 'Invert', exact: true }).click();
  await page.getByRole('button', { name: 'Close a.jpg' }).click();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await expect(page.getByRole('button', { name: 'None', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(undo).toBeDisabled();
});

test('another tab frees the photo that was on screen, and brings it back', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 900, 600) });
  await expect.poll(async () => (await kept(page)).workers).toBe(1);
  await page.getByRole('tab', { name: 'Text' }).click();
  await expect.poll(async () => (await kept(page)).workers).toBe(0);
  await page.getByRole('tab', { name: /Photos/ }).click();
  await expect.poll(async () => page.locator('.image canvas').evaluate((c: HTMLCanvasElement) => c.width)).toBe(900);
});

test('leaving the site empties a page the browser keeps for the Back button', async ({ editor: page }) => {
  await open(page, { name: 'a.jpg', buffer: await picture(page, 300, 200) }, await fixture('phone.mov'));
  await done(page);
  await expect(page.getByRole('tab', { name: 'Video 1' })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(page.getByRole('heading', { name: 'Open an image to start' })).toBeVisible();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('stores nothing but its own files and settings', async ({ editor: page }) => {
  await open(page, { name: 'secret.jpg', buffer: await picture(page, 300, 200) }, await fixture('phone.mov'));
  await smaller(page);
  await compress(page);
  const stored = await page.evaluate(async () => {
    const urls: string[] = [], root = await navigator.storage.getDirectory(), files: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(r.url);
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) files.push(name);
    return { urls, files, databases: (await indexedDB.databases()).length, session: sessionStorage.length, settings: Object.keys(localStorage), text: JSON.stringify(localStorage) };
  });
  expect(stored.urls.filter((u) => new URL(u).origin !== new URL(page.url()).origin)).toEqual([]);
  expect(stored).toMatchObject({ files: [], databases: 0, session: 0 });
  expect(stored.settings.filter((k) => !['compress', 'sound'].includes(k))).toEqual([]);
  expect(stored.text).not.toContain('secret');
});

test('copied, joined and tagged sounds are gone once closed', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Sound');
  await page.getByRole('button', { name: 'Open the sound in Audio' }).click();
  await expect(page.locator('.document')).toContainText('0:04');
  await tool(page, 'Trim, cut and paste');
  await page.getByLabel('End', { exact: true }).fill('1');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await page.getByRole('button', { name: 'Paste', exact: true }).click();
  await tool(page, 'Details and tags');
  await page.evaluate(async () => {
    const list = new DataTransfer(), input = document.querySelector<HTMLInputElement>('.options input[type=file]')!;
    const c = new OffscreenCanvas(60, 60);
    c.getContext('2d')!.fillRect(0, 0, 60, 60);
    list.items.add(new File([await c.convertToBlob()], 'cover.png', { type: 'image/png' }));
    input.files = list.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByRole('img', { name: 'Cover' })).toBeVisible();
  await page.getByRole('button', { name: /^Close phone/ }).click();
  await page.getByRole('tab', { name: /Video/ }).click();
  await page.getByRole('button', { name: 'Close phone.mov' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('a closed PDF leaves nothing behind', async ({ editor: page }) => {
  await pdfTab(page);
  await tool(page, 'Images to PDF');
  await openPdfs(page, { name: 'a.jpg', buffer: await picture(page, 600, 400) });
  await page.getByRole('button', { name: 'Make PDF' }).click();
  await expect(pages(page)).toHaveCount(1);
  await expect.poll(async () => (await kept(page)).workers).toBe(1);
  await page.getByRole('button', { name: 'Close images.pdf' }).click();
  await expect.poll(() => kept(page)).toEqual(nothing);
});

test('closing PDFs after working on them leaves nothing behind', async ({ editor: page }) => {
  await openPdfs(page, { name: 'a.pdf', buffer: await textPdf('one', 'two') });
  await tool(page, 'Text, draw and sign');
  await page.getByRole('radio', { name: /^Signature or/ }).check();
  // Set from inside the page, so that Playwright holds on to nothing.
  await page.evaluate(async () => {
    const list = new DataTransfer(), input = document.querySelector<HTMLInputElement>('.options input[type=file]')!;
    const c = new OffscreenCanvas(60, 20);
    c.getContext('2d')!.fillRect(0, 0, 60, 20);
    list.items.add(new File([await c.convertToBlob()], 'sig.png'));
    input.files = list.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Put in the middle of the page' }).click();
  await tool(page, 'Redact and remove hidden data');
  await page.getByRole('button', { name: 'Add a box in the middle' }).click();
  await tool(page, 'Copy text out');
  await page.getByRole('button', { name: 'All pages' }).click();
  await expect(page.getByLabel('All pages', { exact: true })).toBeVisible();
  // Only the open file keeps a worker.
  await expect.poll(async () => (await kept(page)).workers).toBe(1);
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect.poll(async () => (await kept(page))).toMatchObject({ workers: 0, links: 0, left: '' });
});
