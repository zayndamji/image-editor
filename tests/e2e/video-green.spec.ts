import { apply, expect, save, test, tool } from './helpers';
import { openVideo, watch } from './video-helpers';

/** The clip shows skin (left) and gray (right) in front of a green screen that is darker on the left. */
const corners: [number, number][] = [[0.03, 0.05], [0.97, 0.05], [0.03, 0.95], [0.97, 0.95]];
const near = (a: number[], b: number[], by: number) => { for (const i of [0, 1, 2]) expect(Math.abs(a[i] - b[i]), `${a} is not ${b}`).toBeLessThan(by); };

test('puts a color behind someone in front of an unevenly lit green screen, with no green left at the edge', async ({ editor: page }) => {
  await openVideo(page, 'green.webm');
  await tool(page, 'Green screen');
  await page.getByLabel('Replace the color of the screen').check();
  await page.getByLabel('Put behind it').selectOption('color');
  await page.getByLabel('Fill color', { exact: true }).fill('#2040c0');
  await apply(page);
  const edge: [number, number][] = [-4, -2, 0, 2, 4].map((d) => [(90 + d) / 320, 0.6]);
  const { at } = await watch(page, (await save(page)).bytes, 1, ...corners, [0.4, 0.6], [0.6, 0.6], ...edge);
  for (const corner of at.slice(0, 4)) near(corner, [32, 64, 192], 12);
  near(at[4], [205, 150, 125], 16);
  near(at[5], [120, 120, 120], 16);
  for (const [r, g, b] of at.slice(6)) {
    expect(g, `green at the edge: ${r} ${g} ${b}`).toBeLessThan(Math.max(r, b) + 6);
    // Each pixel is a mix of skin and blue. The dark line a leftover of the screen makes is neither.
    const skin = Math.min(1, Math.max(0, (r - 32) / 173));
    expect(Math.abs(b - (192 + (125 - 192) * skin)), `dirty edge: ${r} ${g} ${b}`).toBeLessThan(28);
  }
});

test('shows a picture behind it, together with a color change and a look', async ({ editor: page }) => {
  await openVideo(page, 'green.webm');
  await tool(page, 'Green screen');
  await page.getByLabel('Replace the color of the screen').check();
  const red = Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(64, 48), x = c.getContext('2d')!;
    x.fillStyle = '#c02020'; x.fillRect(0, 0, 64, 24); x.fillStyle = '#e0e020'; x.fillRect(0, 24, 64, 24);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  }));
  await page.getByLabel('Use a picture as background').setInputFiles({ name: 'behind.png', mimeType: 'image/png', buffer: red });
  await apply(page);
  await tool(page, 'Looks');
  await page.getByRole('button', { name: 'Grayscale', exact: true }).click();
  await apply(page);
  const { at } = await watch(page, (await save(page)).bytes, 1, ...corners, [0.4, 0.6], [0.4, 0.35], [0.4, 0.85]);
  // The background keeps its colors and stands upright; the person is gray, and also stands upright.
  near(at[0], [192, 32, 32], 14);
  near(at[2], [224, 224, 32], 14);
  expect(Math.max(...at[4].slice(0, 3)) - Math.min(...at[4].slice(0, 3))).toBeLessThan(10);
  near(at[6], at[4], 14);
});

test('shows the original while a button is held, or left of a line', async ({ editor: page }) => {
  await openVideo(page, 'green.webm');
  await tool(page, 'Looks');
  await expect(page.getByRole('button', { name: 'See original' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Invert', exact: true }).click();
  // The corners on the screen: left, then right. The green is bright, and its opposite is a purple.
  const seen = async () => {
    const stage = page.locator('.stage .image'), shot = await stage.screenshot(), box = (await stage.boundingBox())!;
    return page.evaluate(async ({ data, w }) => {
      const m = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))])), x = new OffscreenCanvas(m.width, m.height).getContext('2d')!;
      x.drawImage(m, 0, 0);
      return [0.08, 0.92].map((u) => { const [r, g] = x.getImageData(m.width * u, m.height * 0.2, 1, 1).data; return g > r ? 'before' : 'after'; }).join(' ') + (w ? '' : '!');
    }, { data: shot.toString('base64'), w: box.width });
  };
  await expect.poll(seen).toBe('after after');
  const hold = page.getByRole('button', { name: 'See original' });
  await hold.hover();
  await page.mouse.down();
  await expect.poll(seen).toBe('before before');
  await page.mouse.up();
  await expect.poll(seen).toBe('after after');
  await page.getByRole('button', { name: 'Split view' }).click();
  await expect.poll(seen).toBe('before after');
});
