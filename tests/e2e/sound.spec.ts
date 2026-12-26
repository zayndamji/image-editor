import type { Page } from '@playwright/test';
import { detectFormat } from '../../src/lib/files';
import { expect, open, save, test, tool } from './helpers';

/** A WAV file: 200 Hz on the left for the first half, 800 Hz after that, and silence on the right. */
function wav(seconds: number, rate = 44_100) {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(10_000 * Math.sin((2 * Math.PI * (i < n / 2 ? 200 : 800) * i) / rate)), 44 + i * 4);
  return b;
}
/** Decodes a saved sound: its length, and pitch and level of the left side around some times. */
const listen = (page: Page, bytes: Buffer, ...times: number[]) => page.evaluate(async ({ data, times }) => {
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), b = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(raw.buffer);
  return { seconds: b.duration, channels: b.numberOfChannels, at: times.map((t) => {
    const c = b.getChannelData(0).subarray((t - 0.1) * 48_000, (t + 0.1) * 48_000);
    let n = 0, most = 0;
    for (let i = 1; i < c.length; i++) { if (c[i - 1] < 0 && c[i] >= 0) n++; most = Math.max(most, Math.abs(c[i])); }
    return { hz: n * 5, level: most };
  }) };
}, { data: bytes.toString('base64'), times });
/** Counting waves for a fifth of a second is right to within 5 Hz. */
const near = (hz: number, want: number) => expect(Math.abs(hz - want)).toBeLessThan(11);
const openSound = async (page: Page, seconds = 4) => { await open(page, { name: 'tone.wav', buffer: wav(seconds) }); await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible(); };
const field = (page: Page, name: string, value: string) => page.getByLabel(name, { exact: true }).fill(value).then(() => page.keyboard.press('Tab'));

test('opens a sound in its own tab, and keeps only a selected part', async ({ editor: page }) => {
  await openSound(page);
  await expect(page.getByRole('tab', { name: 'Audio 1' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await field(page, 'Start', '1');
  await field(page, 'End', '2.5');
  await page.getByRole('button', { name: 'Keep only this part' }).click();
  await expect(page.locator('footer')).toContainText('0:01.5');
  const { name, bytes } = await save(page), heard = await listen(page, bytes, 0.5, 1.25);
  expect(name).toBe('tone-edited.wav');
  expect(heard.seconds).toBeCloseTo(1.5, 2);
  near(heard.at[0].hz, 200);
  near(heard.at[1].hz, 800);
});

test('selects by dragging, removes that part, and undoes it', async ({ editor: page }) => {
  await openSound(page);
  const stage = (await page.locator('.stage').boundingBox())!, y = stage.y + stage.height / 2;
  await page.mouse.move(stage.x + stage.width / 4, y);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width / 2, y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByText('0:01.0 selected.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove this part' }).click();
  await expect(page.locator('footer')).toContainText('0:03.0');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('footer')).toContainText('0:04.0');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.locator('footer')).toContainText('0:03.0');
});

for (const [button, format, type] of [['Opus', 'ogg', 'ogg'], ['MP3', 'mp3', 'mp3'], ['M4A', 'm4a', 'm4a']]) {
  test(`makes ${button} files that open again`, async ({ editor: page }) => {
    await openSound(page);
    await tool(page, 'Compress and convert');
    await page.getByRole('button', { name: button, exact: true }).click();
    await page.getByRole('button', { name: `Make ${button}` }).click();
    await expect(page.locator('footer')).toContainText('smaller', { timeout: 15_000 });
    const { name, bytes } = await save(page), heard = await listen(page, bytes, 1, 3);
    expect(name).toBe(`tone.${format}`);
    expect(['m4a', 'mp4']).toContain(type === 'm4a' ? detectFormat(bytes) : 'm4a');
    if (type !== 'm4a') expect(detectFormat(bytes)).toBe(type);
    expect(Math.abs(heard.seconds - 4)).toBeLessThan(0.1);
    near(heard.at[0].hz, 200);
    near(heard.at[1].hz, 800);
    await open(page, { name: `again.${format}`, buffer: bytes });
    await expect(page.getByRole('tab', { name: 'Audio 2' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test('changes speed, volume and fades only when applied', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Speed');
  await field(page, 'Speed value', '200');
  await expect(page.getByText('It is now 0:02.0 long.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await tool(page, 'Volume');
  await field(page, 'Change volume value', '-6');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await tool(page, 'Fade in and out');
  await field(page, 'Fade in value', '0.5');
  await page.getByRole('button', { name: 'Discard' }).click();
  const heard = await listen(page, (await save(page)).bytes, 0.2, 1.5);
  expect(heard.seconds).toBeCloseTo(2, 2);
  expect(Math.abs(heard.at[0].hz - 200)).toBeLessThan(15); // same pitch
  expect(heard.at[0].level).toBeCloseTo(0.153, 1);
  expect(Math.abs(heard.at[1].hz - 800)).toBeLessThan(25);
});

test('plays, and pauses when the tab is left', async ({ editor: page }) => {
  await openSound(page);
  const now = async () => Number(await page.getByRole('slider', { name: 'Position' }).getAttribute('aria-valuenow'));
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(now).toBeGreaterThan(0.2);
  await page.getByRole('tab', { name: 'Photos' }).click();
  await page.getByRole('tab', { name: /Audio/ }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
});

test('opens a video file that has only sound, and explains a damaged sound', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'M4A', exact: true }).click();
  await page.getByRole('button', { name: 'Make M4A' }).click();
  await expect(page.locator('footer')).toContainText('smaller', { timeout: 15_000 });
  const { bytes } = await save(page);
  bytes.write('isom', 8); // now it looks like any MP4
  await page.reload();
  await open(page, { name: 'talk.mp4', buffer: bytes });
  await expect(page.getByRole('tab', { name: 'Audio 1' })).toHaveAttribute('aria-selected', 'true');
  await open(page, { name: 'broken.mp3', buffer: Buffer.from('ID3 not really a sound') });
  await expect(page.getByRole('alert')).toContainText('broken.mp3 could not be opened');
});

test('fits a phone with a sound open', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await openSound(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  expect((await page.locator('.stage').boundingBox())!.height).toBeGreaterThan(80);
});
