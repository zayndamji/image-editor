import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, open, picture, save, test, tool } from './helpers';

const names = (bytes: Uint8Array) => Object.keys(unzipSync(bytes)).sort();
const line = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('button', { name, exact: true }) });
const pick = (page: Page, name: string) => page.getByRole('checkbox', { name: `Choose ${name}`, exact: true }).click();
const zipTab = (page: Page) => page.getByRole('tab', { name: /^ZIP/ }).click();
const add = (page: Page, ...files: { name: string; text: string }[]) => page.getByLabel('Choose files').setInputFiles(files.map((f) => ({ name: f.name, mimeType: 'text/plain', buffer: Buffer.from(f.text) })));
const bag = async (page: Page) => Buffer.from(zipSync({ 'pictures/a.jpg': new Uint8Array(await picture(page, 300, 200)), 'pictures/more/b.txt': strToU8('deep'), 'notes.txt': strToU8('hello from the zip'), '../../evil.txt': strToU8('x') }));

test('looks through a ZIP, shows a file, saves one and opens one in its own tab', async ({ editor: page }) => {
  await open(page, { name: 'bag.zip', buffer: await bag(page) });
  await expect(page.getByRole('tab', { name: 'ZIP 1' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect(line(page, 'pictures')).toContainText('2 files');
  await expect(page.locator('tbody')).toContainText('cleaned up');
  await page.getByRole('button', { name: 'notes.txt', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'notes.txt' })).toContainText('hello from the zip');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'pictures', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Folders' })).toContainText('pictures');
  await page.getByRole('button', { name: 'a.jpg', exact: true }).click();
  await expect.poll(() => page.getByRole('dialog').locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await pick(page, 'a.jpg');
  const one = await save(page, 'Save the file');
  expect(one.name).toBe('a.jpg');
  await page.getByRole('button', { name: 'Open in the editor' }).click();
  await expect(page.getByRole('tab', { name: 'Photos 1' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Close a.jpg' })).toBeVisible();
});

test('takes everything out into a new folder, with the folders in it', async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { showDirectoryPicker: () => unknown }).showDirectoryPicker = () => navigator.storage.getDirectory(); });
  await page.goto('/');
  const files = () => page.evaluate(async () => {
    const out: string[] = [], walk = async (d: FileSystemDirectoryHandle, at: string) => { for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) if (h.kind === 'directory') await walk(h as FileSystemDirectoryHandle, `${at}${name}/`); else out.push(`${at}${name}: ${(await (h as FileSystemFileHandle).getFile()).size}`); };
    await walk(await navigator.storage.getDirectory(), '');
    return out.sort();
  });
  await open(page, { name: 'bag.zip', buffer: Buffer.from(zipSync({ 'x/a.txt': strToU8('one'), 'x/A.txt': strToU8('four'), 'b.txt': strToU8('') })) });
  await page.getByRole('button', { name: /^Save all 3 files/ }).click();
  await expect(page.locator('.message')).toContainText('Saved 3 files in the folder “bag”');
  expect(await files()).toEqual(['bag/b.txt: 0', 'bag/x/A 2.txt: 4', 'bag/x/a.txt: 3'].sort());
  await page.getByRole('button', { name: /^Save all 3 files/ }).click(); // never over what is there
  await expect(page.locator('.message')).toContainText('“bag 2”');
});

test('without folders to save into, files come one after another', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'showDirectoryPicker', { value: undefined }); });
  await page.goto('/');
  await open(page, { name: 'bag.zip', buffer: await bag(page) });
  const got: string[] = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  await page.getByRole('button', { name: 'Save all 4 files' }).click();
  await expect.poll(() => got.sort()).toEqual(['a.jpg', 'b.txt', 'evil.txt', 'notes.txt']);
});

test('makes a ZIP, adds to a folder, renames, moves, removes, and takes steps back', async ({ editor: page }) => {
  await zipTab(page);
  await tool(page, 'Add files');
  await add(page, { name: 'one.txt', text: 'one' }, { name: 'two.txt', text: 'two' });
  await expect(page.getByLabel('Name of the ZIP')).toHaveValue('files.zip');
  await tool(page, 'Rename and move');
  await page.getByLabel('New folder').fill('Letters');
  await page.getByRole('button', { name: 'Make the folder' }).click();
  await pick(page, 'one.txt');
  await page.getByLabel('Move to').selectOption('Letters/');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await pick(page, 'two.txt');
  await page.getByLabel('Name', { exact: true }).fill('second.md');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByRole('button', { name: 'Letters', exact: true }).click();
  await tool(page, 'Add files');
  await add(page, { name: 'one.txt', text: 'new one' }, { name: 'three.txt', text: 'three' });
  await expect(page.locator('.message')).toContainText('1 file was replaced');
  await pick(page, 'three.txt');
  await page.keyboard.press('Delete');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await page.getByLabel('Name of the ZIP').fill('post');
  const out = await save(page);
  expect(out.name).toBe('post.zip');
  expect(names(out.bytes)).toEqual(['Letters/', 'Letters/one.txt', 'Letters/three.txt', 'second.md']);
  expect(Buffer.from(unzipSync(out.bytes)['Letters/one.txt']).toString()).toBe('new one');
  await expect(page.locator('.document')).toContainText('saved');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
});

test('cleans up, packs smaller and checks', async ({ editor: page }) => {
  await open(page, { name: 'mac.zip', buffer: Buffer.from(zipSync({ 'a.txt': [strToU8('same '.repeat(4000)), { level: 0 }], '__MACOSX/._a.txt': strToU8('m'), '.DS_Store': strToU8('d'), 'b.txt': strToU8('same '.repeat(4000)), 'empty/': new Uint8Array() })) });
  await tool(page, 'Clean up');
  await page.getByRole('button', { name: 'Remove all 2' }).click();
  await page.getByRole('button', { name: 'Remove it' }).first().click();
  await page.getByRole('button', { name: 'Remove it' }).click();
  await tool(page, 'Compress');
  await page.getByLabel('Pack everything as small as possible').check();
  const out = await save(page);
  expect(names(out.bytes)).toEqual(['a.txt']);
  expect(out.bytes.length).toBeLessThan(400);
  await expect(page.locator('.message')).toContainText('smaller than before');
  await tool(page, 'Details and check');
  await page.getByRole('button', { name: 'Check that all files are whole' }).click();
  await expect(page.locator('.message')).toContainText('The file is whole');
});

test('locks a ZIP, and opens a locked one only with its password', async ({ editor: page }) => {
  await open(page, { name: 'bag.zip', buffer: Buffer.from(zipSync({ 'secret.txt': strToU8('the secret words') })) });
  await tool(page, 'Password');
  await page.getByLabel('Password', { exact: true }).fill('open sesame');
  await page.getByRole('button', { name: 'Set the password' }).click();
  const locked = await save(page);
  expect(Buffer.from(locked.bytes).includes('the secret words')).toBe(false);
  await page.getByRole('button', { name: 'Close bag.zip' }).click();
  await open(page, { name: 'locked.zip', buffer: locked.bytes });
  await expect(page.getByRole('button', { name: 'secret.txt Locked' })).toBeDisabled();
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toContainText('does not open it');
  await page.getByLabel('Password', { exact: true }).fill('open sesame');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'secret.txt', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('the secret words');
  await page.keyboard.press('Escape');
  await tool(page, 'Password');
  await page.getByRole('button', { name: 'Remove the password' }).click();
  expect(Buffer.from(unzipSync((await save(page)).bytes)['secret.txt']).toString()).toBe('the secret words');
});

test('splits into ZIPs of a size, and joins two', async ({ editor: page }) => {
  const noise = (n: number) => Uint8Array.from({ length: 80_000 }, (_, i) => (Math.imul(i + n, 2654435761) >>> 13) & 255);
  await open(page, { name: 'big.zip', buffer: Buffer.from(zipSync({ 'a': [noise(1), { level: 0 }], 'b': [noise(2), { level: 0 }], 'c': [noise(3), { level: 0 }] })) }, { name: 'small.zip', buffer: Buffer.from(zipSync({ 'a': strToU8('other') })) });
  await tool(page, 'Split into ZIPs');
  await page.getByLabel('Largest size of each, in MB').fill('0.2');
  const got: { name: string; path: string }[] = [];
  page.on('download', (d) => void d.path().then((path) => got.push({ name: d.suggestedFilename(), path })));
  await page.getByRole('button', { name: 'Save 2 ZIPs' }).click();
  await expect.poll(() => got.map((g) => g.name).sort()).toEqual(['big-1.zip', 'big-2.zip']);
  for (const g of got) expect(execFileSync('unzip', ['-tq', g.path]).toString()).toContain('No errors');
  await tool(page, 'Join ZIPs');
  await page.getByRole('button', { name: 'Add small.zip' }).click();
  expect(names((await save(page)).bytes)).toEqual(['a', 'b', 'c', 'small/a']);
});

test('says what is wrong with a damaged ZIP or file in it', async ({ editor: page }) => {
  const zip = Buffer.from(zipSync({ 'a.txt': strToU8('abc'.repeat(100)) }));
  await open(page, { name: 'cut.zip', buffer: zip.subarray(0, zip.length - 30) });
  await expect(page.getByRole('alert')).toContainText('damaged or cut off');
  const lying = Buffer.from(zip);
  lying.writeUInt32LE(10, lying.indexOf('PK\x01\x02') + 24);
  await open(page, { name: 'bomb.zip', buffer: lying });
  await page.getByRole('button', { name: 'a.txt', exact: true }).click();
  await expect(page.locator('.message').last()).toContainText('damaged');
});

test('packs a dropped folder with the folders in it', async ({ editor: page }, info) => {
  mkdirSync(info.outputPath('trip/day 1'), { recursive: true });
  writeFileSync(info.outputPath('trip/a.txt'), 'a');
  writeFileSync(info.outputPath('trip/day 1/b.txt'), 'b');
  await zipTab(page);
  const cdp = await page.context().newCDPSession(page), data = { items: [], files: [info.outputPath('trip')], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: 640, y: 300, data });
  await expect(page.getByLabel('Name of the ZIP')).toHaveValue('trip.zip');
  expect(names((await save(page)).bytes)).toEqual(['trip/a.txt', 'trip/day 1/b.txt']);
});

test('keeps files to pack on its tab, and opens documents that are ZIPs', async ({ editor: page }) => {
  await open(page, { name: 'letter.docx', buffer: Buffer.from(zipSync({ '[Content_Types].xml': strToU8('<x/>'), 'word/document.xml': strToU8('<w/>') })) });
  await expect(page.getByRole('button', { name: 'word', exact: true })).toBeVisible();
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 200, 100) }); // joins the ZIP on screen
  await expect(page.getByRole('button', { name: 'photo.jpg', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Photos', exact: true })).toBeVisible();
  expect((await save(page)).name).toBe('letter.docx');
});

test('a closed ZIP asks first when it was changed, and long lists stay quick', async ({ page }) => {
  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.message()); void d.accept(); });
  await page.goto('/');
  await open(page, { name: 'many.zip', buffer: Buffer.from(zipSync(Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`f/${i}.txt`, strToU8(String(i))])))) });
  await page.getByRole('button', { name: 'f', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(300);
  await page.getByRole('searchbox', { name: 'Find a file' }).fill('4321');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await pick(page, 'f/4321.txt');
  await page.locator('.foot').getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.foot')).toContainText('4,999 files');
  await page.getByRole('button', { name: 'Close many.zip' }).click();
  expect(asked).toEqual(['Close many.zip without saving?']);
});

test('fits a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { name: 'photos from the trip.zip', buffer: Buffer.from(zipSync(Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`a rather long file name of a holiday picture number ${i}.jpg`, new Uint8Array(1000 * i)])))) });
  await expect(page.locator('tbody tr')).toHaveCount(14);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.locator('.scroll').evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await expect(page.getByRole('button', { name: /^Save all 14 files/ })).toBeInViewport();
});
