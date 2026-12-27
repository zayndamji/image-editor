import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { apply, compress, done, expect, open, save, test, tool } from './helpers';

const python = `
import sys, json
from PIL import Image, ImageSequence
im = Image.open(sys.argv[1])
out = []
for i in range(getattr(im, 'n_frames', 1)):
    im.seek(i)
    f = im.convert('RGBA')
    out.append({'ms': im.info.get('duration'), 'w': f.width, 'h': f.height, 'left': f.getpixel((2, 2)), 'right': f.getpixel((f.width - 3, f.height - 3))})
print(json.dumps({'format': im.format, 'loop': im.info.get('loop'), 'frames': out}))
`;
/** Reads a saved file with Pillow, which shares no code with the app. */
function read(bytes: Buffer, name: string): { format: string; loop: number; frames: { ms: number; w: number; h: number; left: number[]; right: number[] }[] } {
  const path = join(mkdtempSync(join(tmpdir(), 'anim-')), name);
  writeFileSync(path, bytes);
  return JSON.parse(execFileSync('python3', ['-I', '-c', python, path]).toString());
}
const near = (a: number[], b: number[]) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) < 30);
const red = [220, 0, 0], green = [0, 200, 0], blue = [0, 0, 220], white = [255, 255, 255];

async function flat(page: Page, color: number[], w = 60, h = 40) {
  return Buffer.from(await page.evaluate(async ({ color, w, h }) => {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d')!;
    x.fillStyle = `rgb(${color})`;
    x.fillRect(0, 0, w, h);
    return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }, { color, w, h }));
}
const add = async (page: Page, ...files: Buffer[]) => {
  await page.getByLabel('Add pictures as frames').setInputFiles(files.map((buffer, i) => ({ name: `f${i}.png`, mimeType: 'image/png', buffer })));
};
const set = async (page: Page, label: string, value: string) => { const f = page.getByLabel(label); await f.fill(value); await f.press('Tab'); };

/** An animation of red, green, green and blue frames, made from a still picture. */
async function build(page: Page) {
  await open(page, { name: 'a.png', buffer: await flat(page, red) });
  await tool(page, 'Animation');
  await add(page, await flat(page, green), await flat(page, green), await flat(page, blue));
  await expect(page.getByRole('list', { name: 'Frames' }).getByRole('button')).toHaveCount(4);
}
const order = (frames: { left: number[] }[]) => frames.map((f) => [red, green, blue, white].findIndex((c) => near(f.left, c)));

test('adds, times, moves and removes frames, and undoes it', async ({ editor: page }) => {
  await build(page);
  const list = page.getByRole('list', { name: 'Frames' });
  await list.getByRole('button', { name: 'Frame 4,' }).click();
  await set(page, 'Time of this frame in ms', '300');
  await page.getByRole('button', { name: 'Move earlier' }).click();
  await page.getByRole('button', { name: 'Move earlier' }).click();
  await list.getByRole('button', { name: 'Frame 1,' }).click();
  await page.getByRole('button', { name: 'Remove frame' }).click();
  await expect(list.getByRole('button')).toHaveCount(3);
  await apply(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('doesn’t move')).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo' }).click();
  await tool(page, 'Compress and convert');
  await compress(page, 'gif');
  const out = read((await save(page)).bytes, 'a.gif');
  expect(order(out.frames)).toEqual([2, 1, 1]);
  expect(out.frames.map((f) => f.ms)).toEqual([300, 500, 500]);
});

for (const [format, name, kind] of [['webp', 'a.webp', 'WEBP'], ['png', 'a-edited.png', 'PNG']] as const) {
  test(`saves an animated ${kind} that keeps its frames when opened again`, async ({ editor: page }) => {
    await build(page);
    await page.getByLabel('Plays').selectOption('3');
    await page.getByLabel('Drop repeated frames').check();
    await apply(page);
    await tool(page, 'Compress and convert');
    await page.getByLabel('Format').selectOption(format);
    if (format === 'webp') await page.getByLabel('Keep every pixel exact').check();
    else await page.getByLabel('Keep every pixel exact').check();
    await compress(page);
    await expect(page.locator('.document')).toContainText('3 frames');
    const saved = await save(page);
    const out = read(saved.bytes, name);
    expect(out.format).toBe(kind);
    expect(out.loop).toBe(3);
    expect(order(out.frames)).toEqual([0, 1, 2]);
    expect(out.frames.map((f) => Math.round(f.ms))).toEqual([500, 1000, 500]);

    // Opened again: three frames, and saving as GIF keeps them, their times and how often they play.
    await page.getByRole('button', { name: 'Close a.png' }).click();
    await open(page, { name: `again.${format}`, buffer: saved.bytes });
    await tool(page, 'Animation');
    await expect(page.getByRole('list', { name: 'Frames' }).getByRole('button')).toHaveCount(3);
    await expect(page.getByLabel('Plays')).toContainText('As the file does (3)');
    await tool(page, 'Compress and convert');
    await compress(page, 'gif');
    const gif = read((await save(page)).bytes, 'again.gif');
    expect(order(gif.frames)).toEqual([0, 1, 2]);
    expect(gif.frames.map((f) => f.ms)).toEqual([500, 1000, 500]);
    expect(gif.loop).toBe(2); // a GIF counts the times after the first
  });
}

test('keeps transparency and changed parts right in every format', async ({ editor: page }) => {
  // Frame 1 is all red. Frame 2 is clear but for a white corner, so what was there must go.
  const part = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="20" height="20" fill="#fff"/></svg>');
  await open(page, { name: 'a.png', buffer: await flat(page, red) });
  await tool(page, 'Animation');
  await page.getByLabel('Add pictures as frames').setInputFiles({ name: 'p.svg', mimeType: 'image/svg+xml', buffer: part });
  await apply(page);
  await tool(page, 'Compress and convert');
  for (const format of ['png', 'webp', 'gif']) {
    await compress(page, format);
    const out = read((await save(page)).bytes, `t.${format}`);
    expect(out.frames.length, format).toBe(2);
    expect(near(out.frames[1].left, white), `${format} ${out.frames[1].left}`).toBe(true);
    expect(out.frames[1].right[3], format).toBe(0);
    expect(near(out.frames[0].right, red), format).toBe(true);
  }
  await page.getByLabel('Save only the chosen frame').check();
  await compress(page, 'webp');
  expect(read((await save(page)).bytes, 's.webp').frames).toHaveLength(1);
});

test('a cut-off animation gives a plain error', async ({ editor: page }) => {
  await build(page);
  await apply(page);
  await tool(page, 'Compress and convert');
  await compress(page, 'webp');
  const bytes = (await save(page)).bytes;
  await page.locator('input[type=file]').first().setInputFiles({ name: 'cut.webp', mimeType: 'image/webp', buffer: bytes.subarray(0, Math.floor(bytes.length * 0.6)) });
  await done(page);
  await expect(page.locator('#editor')).toBeVisible();
});
