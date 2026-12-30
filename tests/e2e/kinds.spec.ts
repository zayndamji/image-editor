import { expect, open, picture, test } from './helpers';

const names = ['Photos', 'Video', 'Audio', 'Text', 'PDF', 'ZIP'];

test('the kinds of file are in a column at the side, all in sight in a low window', async ({ editor: page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  const boxes = [];
  for (const name of names) {
    const tab = page.getByRole('tab', { name });
    await expect(tab).toBeInViewport({ ratio: 1 });
    boxes.push((await tab.boundingBox())!);
  }
  for (const [i, b] of boxes.entries()) if (i) { expect(b.x).toBe(boxes[0].x); expect(b.y).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height); }
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
  await page.getByRole('tab', { name: 'Photos' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('tab', { name: 'Video' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('tab', { name: names.at(-1)! })).toHaveAttribute('aria-selected', 'true');
});

for (const width of [360, 390, 820]) test(`at ${width} px the kinds are a strip on top that brings the open one into view`, async ({ editor: page }) => {
  await page.setViewportSize({ width, height: 800 });
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'horizontal');
  await open(page, { name: 'a.png', buffer: await picture(page, 300, 200, 'image/png') });
  await page.getByRole('tab', { name: /^Photos/ }).focus();
  for (const name of [...names.slice(1), names[0]]) {
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name })).toBeInViewport({ ratio: 0.99 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await expect(page.getByRole('button', { name: 'Settings' })).toBeInViewport({ ratio: 1 });
});
