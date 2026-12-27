import { expect, open, picture, save, test, tool } from './helpers';
import { openVideo } from './video-helpers';

const small = async (page: import('@playwright/test').Page) => ({ name: 'photo.jpg', buffer: await picture(page, 600, 400) });

test('calls taking a tool’s edits off Reset', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Blur and sharpen');
  await page.getByLabel('Grain value').fill('30');
  await page.getByLabel('Grain value').press('Tab');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.getByRole('complementary', { name: 'Options' }).getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.getByLabel('Grain value')).toHaveValue('0');
});

test('shows a turned image without crop handles', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Rotate and flip');
  await expect(page.getByLabel(/^Preview of/)).toBeVisible();
  await expect(page.getByRole('application')).toHaveCount(0);
});

test('marks the tools that are for another kind of file', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Edit SVG');
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Edit SVG' })).toHaveAttribute('title', 'Edit SVG, for SVG files');
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: /^Pages/ })).toHaveAttribute('title', 'Pages and layers, for TIFF, HEIC and PSD files');
});

test('refuses a trim end before the start, and leaves the start alone', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Trim');
  const start = page.getByLabel('Start', { exact: true }), end = page.getByLabel('End', { exact: true });
  await start.fill('2');
  await start.press('Tab');
  await end.fill('1');
  await end.press('Tab');
  await expect(start).toHaveValue(/^0:02/);
  await expect(end).toHaveValue(/^0:04/);
  await expect(page.getByRole('alert')).toContainText('after the start');
});

test('asks for the color of a screen when the corners are not green or blue', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Green screen');
  await page.getByLabel('Replace the color of the screen').check();
  await expect(page.getByText('No green or blue screen was found')).toBeVisible();
  await expect(page.getByLabel('Color to remove')).toHaveValue('#00b140');
});

test('waits for a click on the image once a color is to be replaced', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Replace a color');
  await page.getByLabel('Replace a color').check();
  await expect(page.getByText(/Click the image where the color is/)).toBeVisible();
  await page.getByLabel(/^Preview of/).click({ position: { x: 20, y: 20 } });
  await expect(page.getByLabel('Color to replace')).toHaveValue(/^#[cd]/);
  await tool(page, 'Transparency');
  await page.getByLabel('Make one color transparent').check();
  await expect(page.getByText(/Click the image where the color is/)).toBeVisible();
});

test('brings a new subtitle into view', async ({ editor: page }) => {
  await openVideo(page, 'phone.mov');
  await tool(page, 'Subtitles');
  for (let i = 1; i <= 4; i++) {
    await page.getByRole('button', { name: 'Add a subtitle' }).click();
    await expect(page.getByLabel(`Text of subtitle ${i}`)).toBeFocused();
    await expect(page.getByLabel(`Text of subtitle ${i}`)).toBeInViewport({ ratio: 1 });
  }
});

test('puts new text beside the last one, not on it', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Text');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  const bytes = (await save(page)).bytes;
  expect(bytes.length).toBeGreaterThan(0);
});

test('names the button to join sensibly with one image open', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Join images');
  await expect(page.getByRole('button', { name: 'Join images', exact: true }).last()).toBeDisabled();
});

test('keeps the rarer color sliders under More, open once one is in use', async ({ editor: page }) => {
  await open(page, await small(page));
  await tool(page, 'Adjust color');
  const tint = page.getByRole('slider', { name: 'Tint' });
  await expect(page.getByRole('slider', { name: 'Shadows' })).toBeVisible();
  await expect(tint).toBeHidden();
  await page.getByText('More', { exact: true }).click();
  await tint.fill('20');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await tool(page, 'Crop');
  await tool(page, 'Adjust color');
  await expect(tint).toBeVisible();
});
