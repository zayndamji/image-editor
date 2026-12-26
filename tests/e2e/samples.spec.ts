import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, save, test } from './helpers';

const sample = (name: string) => fileURLToPath(new URL(`../videos/${name}`, import.meta.url));
test.skip(!existsSync(sample('sample-5s.mp4')), 'run npm run videos first');
test.setTimeout(90_000);

for (const [name, size] of [['sample-5s.mp4', '1920 × 1080'], ['sample-vertical-15s.mp4', '1080 × 1920'], ['sample-10s-2160p.mp4', '3840 × 2160'], ['sample-10s.webm', '1920 × 1080']]) {
  test(`${name} gets smaller, and WebM is the smallest`, async ({ editor: page }) => {
    await page.locator('input[type=file]').setInputFiles(sample(name));
    await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 20_000 });
    const sizes: number[] = [];
    for (const format of ['webm', 'mp4']) {
      await page.getByLabel('Format').selectOption(format);
      await page.getByRole('button', { name: 'Compress', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible({ timeout: 40_000 });
      await expect(page.locator('footer')).toContainText(size);
      sizes.push((await save(page)).bytes.length);
      console.log(name, format, (await page.locator('footer .result').innerText()).replace(/\n/g, ', '));
    }
    expect(sizes[0]).toBeLessThan(statSync(sample(name)).size);
    expect(sizes[0]).toBeLessThan(sizes[1] * 0.85);
  });
}
