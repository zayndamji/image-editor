import { expect, open, picture, test, tool } from './helpers';

test('puts a slider back by its name, its knob or Reset', async ({ editor: page }) => {
  await open(page, { name: 'photo.jpg', buffer: await picture(page, 300, 200) });
  await tool(page, 'Adjust color');
  const slider = page.getByRole('slider', { name: 'Brightness' }), name = page.getByText('Brightness', { exact: true }), reset = page.getByRole('button', { name: 'Reset Brightness' });
  await expect(reset).toHaveCount(0);
  await expect(name).toHaveAttribute('title', 'Double-click to reset');
  for (const back of [() => name.dblclick(), () => slider.dblclick(), () => reset.click()]) {
    await page.getByLabel('Brightness value').fill('40');
    await page.getByLabel('Brightness value').press('Tab');
    await expect(reset).toBeVisible();
    await back();
    await expect(slider).toHaveValue('0');
    await expect(reset).toHaveCount(0);
  }
});
