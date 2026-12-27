import { expect, save, test, tool } from './helpers';
import { openVideo, watch } from './video-helpers';

test('names common size limits, and the expected size of a quality', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await expect(page.getByText(/^Usually about [\d.]+ (KB|MB), .* The original is 359 KB\.$/)).toBeVisible();
  await page.getByLabel('A file size').check();
  await page.getByRole('button', { name: 'WhatsApp, 16 MB' }).click();
  await expect(page.getByLabel('Largest size in MB')).toHaveValue('16');
  await page.getByRole('button', { name: 'Half the size' }).click();
  await expect(page.getByLabel('Largest size in MB')).toHaveValue('0.18');
});

test('tries three seconds before all of it', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await expect(page.getByRole('button', { name: 'Try 3 seconds from here' })).toHaveCount(0); // not worth it for 4 seconds
  await tool(page, 'Speed and direction');
  await page.getByLabel('Speed value').fill('50');
  await page.getByLabel('Speed value').blur();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'Try 3 seconds from here' }).click();
  await expect(page.getByText(/^These 3 seconds are .* so the whole would be about/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel('Trial result')).toBeAttached();
  await expect(page.getByText('After, the part you tried')).toBeVisible();
  await expect(page.locator('.document')).toContainText('original'); // the video itself isn't compressed yet
  await page.getByLabel('Quality value').fill('20');
  await page.getByLabel('Quality value').blur();
  await expect(page.getByLabel('Trial result')).toHaveCount(0); // it no longer shows these settings
});

test('sets the trim with I and O', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Trim');
  const position = page.getByRole('slider', { name: 'Position' });
  await position.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('i');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('o');
  await expect(page.getByText('0:01.0 will be kept')).toBeVisible();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  expect(Math.abs((await watch(page, (await save(page)).bytes)).duration - 1)).toBeLessThan(0.1);
});

test('the main button stays in view, and says what came out', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  const press = page.getByRole('button', { name: 'Compress', exact: true });
  await expect(press).toBeInViewport({ ratio: 1 });
  await press.click();
  await expect(page.getByRole('status').filter({ hasText: 'was 359 KB MOV, now' })).toBeVisible({ timeout: 20_000 });
});
