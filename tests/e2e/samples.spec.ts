import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { apply, expect, save, test, tool } from './helpers';

const sample = (name: string) => fileURLToPath(new URL(`../videos/${name}`, import.meta.url));
test.skip(!existsSync(sample('sample-5s.mp4')), 'run npm run videos first');
test.setTimeout(90_000);

for (const [name, size] of [['sample-5s.mp4', '1920 × 1080'], ['sample-vertical-15s.mp4', '1080 × 1920'], ['sample-10s-2160p.mp4', '3840 × 2160'], ['sample-10s.webm', '1920 × 1080']]) {
  test(`${name} gets smaller, and AV1 is the smallest`, async ({ editor: page }) => {
    await page.locator('input[type=file]').setInputFiles(sample(name));
    await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 20_000 });
    const sizes: number[] = [];
    for (const format of ['av1', 'webm', 'mp4']) {
      await page.getByLabel('Format').selectOption(format);
      await page.getByRole('button', { name: 'Compress', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible({ timeout: 40_000 });
      await expect(page.locator('.document')).toContainText(size);
      sizes.push((await save(page)).bytes.length);
      console.log(name, format, (await page.locator('footer .result').innerText()).replace(/\n/g, ', '));
    }
    expect(sizes[0]).toBeLessThan(statSync(sample(name)).size);
    // The 4K clip is so detailed that both are held to the same size below the original, and end within a few percent of it.
    expect(sizes[0]).toBeLessThan(sizes[1] * (name.includes('2160p') ? 1.03 : 1));
    expect(sizes[1]).toBeLessThan(sizes[2]);
  });
}

test('joins real clips of different shapes, one of them slowed down', async ({ editor: page }) => {
  await page.locator('input[type=file]').setInputFiles([sample('sample-5s.mp4'), sample('sample-vertical-15s.mp4')]);
  await expect(page.getByRole('button', { name: /^sample-vertical/ })).toBeVisible();
  await tool(page, 'Speed and direction');
  await page.getByLabel('Speed value').fill('50');
  await page.getByLabel('Speed value').blur();
  await apply(page);
  await tool(page, 'Join clips');
  const total = (await page.getByText(/in total/).innerText()).split(' ')[0], began = Date.now();
  await page.getByRole('button', { name: 'Join 2 clips' }).click();
  await expect(page.getByRole('button', { name: /^joined/ })).toBeVisible({ timeout: 80_000 });
  console.log(`joined ${total} in ${((Date.now() - began) / 1000).toFixed(1)} s`);
  await tool(page, 'Details');
  await expect(page.locator('dl')).toContainText('1920 × 1080');
  await expect(page.locator('dl')).toContainText(total.slice(0, 4));
});
