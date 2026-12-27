import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { detectFormat } from '../../src/lib/files';
import { loudness } from '../../src/lib/loudness';
import { soundTools } from '../../src/ui/catalog';
import { expect, open, picture, save, test, tool } from './helpers';

/** A WAV file: 200 Hz on the left for the first half, 800 Hz after that, and silence on the right. */
function wav(seconds: number, rate = 44_100) {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(10_000 * Math.sin((2 * Math.PI * (i < n / 2 ? 200 : 800) * i) / rate)), 44 + i * 4);
  return b;
}
/** A mono 16-bit WAV of these samples. */
function wavOf(data: Float32Array, rate: number) {
  const b = Buffer.alloc(44 + data.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(data.length * 2, 40);
  data.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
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
  await expect(page.locator('.document')).toContainText('0:01.5');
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
  await expect(page.locator('.document')).toContainText('0:03.0');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.document')).toContainText('0:04.0');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.locator('.document')).toContainText('0:03.0');
});

for (const [button, format, type] of [['Opus', 'ogg', 'ogg'], ['MP3', 'mp3', 'mp3'], ['M4A', 'm4a', 'm4a']]) {
  test(`makes ${button} files that open again`, async ({ editor: page }) => {
    await openSound(page);
    await tool(page, 'Compress and convert');
    await page.getByRole('button', { name: button, exact: true }).click();
    await page.getByRole('button', { name: `Make ${button}` }).click();
    await expect(page.locator('.document')).toContainText('smaller', { timeout: 15_000 });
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

test('changes speed, volume and fades, each kept when the next tool is opened', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Speed');
  await field(page, 'Speed value', '200');
  await expect(page.getByText('It is now 0:02.0 long.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await tool(page, 'Volume');
  await field(page, 'Change volume value', '-6');
  await tool(page, 'Fade in and out');
  await field(page, 'Fade in value', '0.5');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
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
  await expect(page.locator('.document')).toContainText('smaller', { timeout: 15_000 });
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

const openTwo = async (page: Page) => {
  await open(page, { name: 'one.wav', buffer: wav(4) }, { name: 'two.wav', buffer: wav(2) });
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible();
};

test('converts several sounds at once, and saves them as one zip', async ({ editor: page }) => {
  await openTwo(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'MP3', exact: true }).click();
  await page.getByRole('button', { name: 'Make all 2 MP3' }).click();
  await expect(page.getByRole('button', { name: /^one\.wav.*smaller/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /^two\.wav.*smaller/ })).toBeVisible({ timeout: 20_000 });
  const { name, bytes } = await save(page, 'Save all 2 as zip');
  expect(name).toBe('sounds.zip');
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(['one.mp3', 'two.mp3']);
  expect((await listen(page, Buffer.from(files['two.mp3']), 1)).seconds).toBeCloseTo(2, 1);
});

/** The samples of a saved 16-bit WAV. */
function samples(bytes: Buffer) {
  const count = bytes.readUInt16LE(22), rate = bytes.readUInt32LE(24), at = bytes.indexOf('data') + 8, n = bytes.readUInt32LE(at - 4) / 2 / count;
  return { rate, channels: Array.from({ length: count }, (_, c) => Float32Array.from({ length: n }, (_, i) => bytes.readInt16LE(at + (i * count + c) * 2) / 32768)) };
}

test('measures loudness and brings a sound to a target level', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Loudness');
  await expect(page.getByTestId('measured')).toContainText(/-1\d\.\d LUFS/);
  await page.getByRole('button', { name: /^Broadcast/ }).click();
  await expect(page.getByTestId('measured')).toContainText('-23.0 LUFS');
  const { rate, channels } = samples((await save(page)).bytes);
  expect(Math.abs(loudness(channels, rate) - -23)).toBeLessThan(0.2);
});

test('levels every open sound to the same loudness', async ({ editor: page }) => {
  await openTwo(page);
  await tool(page, 'Loudness');
  await page.getByRole('button', { name: 'Level all 2 sounds to -16 LUFS' }).click();
  await expect(page.getByRole('button', { name: /^two\.wav.*edited/ })).toBeVisible();
  const files = unzipSync((await save(page, 'Save all 2 as zip')).bytes);
  for (const data of Object.values(files)) {
    const { rate, channels } = samples(Buffer.from(data));
    expect(Math.abs(loudness(channels, rate) - -16)).toBeLessThan(0.3);
  }
});

test('shifts pitch, shapes tone, adds echo and compresses, each kept when the next is opened', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Pitch');
  await field(page, 'Pitch value', '12');
  await tool(page, 'Equalizer');
  await field(page, 'Bass (150 Hz) value', '6');
  await tool(page, 'Compressor');
  await page.getByRole('button', { name: 'Medium', exact: true }).click();
  await tool(page, 'Echo');
  await page.getByRole('button', { name: 'Hall', exact: true }).click();
  await expect(page.locator('.document')).not.toContainText('0:04.0 edited');
  const heard = await listen(page, (await save(page)).bytes, 1);
  expect(heard.seconds).toBeGreaterThan(5);
  expect(Math.abs(heard.at[0].hz - 400)).toBeLessThan(30);
});

test('removes pauses and reduces noise from the selected quiet part', async ({ editor: page }) => {
  const rate = 16_000, b = wavOf(Float32Array.from({ length: rate * 5 }, (_, i) => (i % 7919 / 7919 - 0.5) * 0.02 + (i > rate && i < rate * 2 || i > rate * 4 ? 0.4 * Math.sin((2 * Math.PI * 300 * i) / rate) : 0)), rate);
  await open(page, { name: 'talk.wav', buffer: b });
  await tool(page, 'Reduce noise');
  await field(page, 'Start', '0');
  await field(page, 'End', '0.8');
  await page.getByRole('button', { name: 'Learn from the selected part' }).click();
  await tool(page, 'Remove silence');
  await page.getByRole('button', { name: 'Find and shorten pauses' }).click();
  await expect(page.locator('.document')).toContainText('0:02.');
  await expect(page.locator('.document')).toContainText('edited');
  const { channels } = samples((await save(page)).bytes);
  expect(channels[0].length / rate).toBeLessThan(2.8);
});

test('joins sounds in the chosen order with a crossfade', async ({ editor: page }) => {
  await openTwo(page);
  await tool(page, 'Join');
  await page.getByRole('button', { name: 'Move two.wav up' }).click();
  await field(page, 'Crossfade value', '0.5');
  await expect(page.getByText('The result will be 0:05.5 long.')).toBeVisible();
  await page.getByRole('button', { name: 'Join 2 sounds' }).click();
  await expect(page.getByRole('tab', { name: 'Audio 3' })).toBeVisible();
  const { name, bytes } = await save(page), heard = await listen(page, bytes, 0.5, 4.8);
  expect(name).toBe('joined.wav');
  expect(heard.seconds).toBeCloseTo(5.5, 1);
  near(heard.at[0].hz, 200);
  near(heard.at[1].hz, 800);
});

test('splits a sound into equal parts, saved as a zip', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Split into files');
  await field(page, 'Number of parts value', '4');
  const { name, bytes } = await save(page, 'Save 4 files as zip');
  expect(name).toBe('tone-parts.zip');
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(['tone-1.wav', 'tone-2.wav', 'tone-3.wav', 'tone-4.wav']);
  expect((await listen(page, Buffer.from(files['tone-4.wav']), 0.5)).seconds).toBeCloseTo(1, 2);
});

test('mixes sounds, each with its own start and volume', async ({ editor: page }) => {
  await openTwo(page);
  await tool(page, 'Mix');
  await field(page, 'Start of two.wav in seconds', '3');
  await field(page, 'Volume of two.wav in dB', '-6');
  await expect(page.getByText('The result will be 0:05.0 long.')).toBeVisible();
  await page.getByRole('button', { name: 'Mix 2 sounds' }).click();
  await expect(page.getByRole('tab', { name: 'Audio 3' })).toBeVisible();
  const { name, bytes } = await save(page), heard = await listen(page, bytes, 1, 4.5);
  expect(name).toBe('mix.wav');
  expect(heard.seconds).toBeCloseTo(5, 1);
  near(heard.at[0].hz, 200);
  expect(heard.at[1].level).toBeCloseTo(0.153, 1);
});

test('zooms into the waveform and scrolls, so a small part can be selected', async ({ editor: page }) => {
  await openSound(page);
  const position = page.getByRole('slider', { name: 'Position' }), stage = (await page.locator('.stage').boundingBox())!, y = stage.y + stage.height / 2;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.mouse.click(stage.x + stage.width - 1, y);
  expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(1, 1);
  await page.getByLabel('Scroll along the sound').fill('3');
  await page.mouse.click(stage.x + stage.width / 2, y);
  expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(3.5, 1);
  await page.mouse.wheel(0, 2000);
  await expect(page.getByLabel('Scroll along the sound')).toHaveCount(0);
  await page.mouse.wheel(0, -500);
  await expect(page.getByLabel('Scroll along the sound')).toBeVisible();
});

test('copies, cuts and pastes, also into another sound, with buttons and keys', async ({ editor: page }) => {
  await openTwo(page);
  await field(page, 'Start', '0');
  await field(page, 'End', '1');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByText('Copied 0:01.0.')).toBeVisible();
  await page.getByRole('button', { name: /^two\.wav/ }).click();
  // A picture that was copied earlier does not get in the way.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(8, 8);
    canvas.getContext('2d')!.fillRect(0, 0, 8, 8);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvas.convertToBlob() })]);
  });
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
  await expect(page.locator('.document')).toContainText('0:03.0');
  await field(page, 'Start', '0');
  await field(page, 'End', '0.5');
  await page.getByRole('button', { name: 'Cut', exact: true }).click();
  await expect(page.locator('.document')).toContainText('0:02.5');
  await page.getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(page.locator('.document')).toContainText('0:03.0');
  await page.getByRole('button', { name: 'Insert silence' }).click();
  await expect(page.locator('.document')).toContainText('0:04.0');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.document')).toContainText('0:02.5');
  const heard = await listen(page, (await save(page)).bytes, 0.7);
  expect(heard.seconds).toBeCloseTo(2.5, 1);
  await tool(page, 'Reverse and repeat');
  await page.getByRole('button', { name: 'Repeat the sound' }).click();
  await expect(page.locator('.document')).toContainText('0:05.0');
});

test('makes FLAC files that open again', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'FLAC', exact: true }).click();
  await page.getByRole('button', { name: 'Make FLAC' }).click();
  await expect(page.locator('.document')).toContainText('smaller', { timeout: 15_000 });
  const { name, bytes } = await save(page), heard = await listen(page, bytes, 1, 3);
  expect(name).toBe('tone.flac');
  expect(detectFormat(bytes)).toBe('flac');
  expect(heard.seconds).toBeCloseTo(4, 1);
  near(heard.at[1].hz, 800);
});

test('edits title, artist, album and cover, which are saved with the sound', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Details and tags');
  await field(page, 'Title', 'Morning');
  await field(page, 'Artist', 'Someone');
  await field(page, 'Album', 'First');
  await page.getByLabel('Choose a cover').setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: await picture(page, 64, 64, 'image/png') });
  await expect(page.getByRole('img', { name: 'Cover' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Cover' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo' }).click();
  for (const format of ['MP3', 'M4A']) {
    await tool(page, 'Compress and convert');
    await page.getByRole('button', { name: format, exact: true }).click();
    await page.getByRole('button', { name: `Make ${format}` }).click();
    await expect(page.locator('.document')).toContainText(/smaller|larger/, { timeout: 15_000 });
    const { name, bytes } = await save(page);
    await open(page, { name: `tagged-${name}`, buffer: bytes });
    await page.getByRole('button', { name: new RegExp(`^tagged-${name}`) }).click();
    await tool(page, 'Details and tags');
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Morning');
    await expect(page.getByLabel('Artist', { exact: true })).toHaveValue('Someone');
    await expect(page.getByLabel('Album', { exact: true })).toHaveValue('First');
    await expect(page.getByRole('img', { name: 'Cover' })).toBeVisible();
    await page.getByRole('button', { name: `Close tagged-${name}` }).click();
  }
});

test('saves up to 30 seconds as a ringtone', async ({ editor: page }) => {
  await openSound(page, 40);
  await tool(page, 'Ringtone');
  await expect(page.getByText('0:30.0 will be saved.')).toBeVisible();
  const { name, bytes } = await save(page, 'Save ringtone');
  expect(name).toBe('tone.m4r');
  expect((await listen(page, bytes, 1)).seconds).toBeCloseTo(30, 0);
});

test('shows sliders with negative ranges at their values', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Loudness');
  await expect(page.getByRole('slider', { name: 'Other level' })).toHaveValue('-16');
  await expect(page.getByRole('slider', { name: 'Highest peak' })).toHaveValue('-1');
});

const chooseSounds = async (page: Page, ...files: { name: string; buffer: Buffer }[]) => {
  await open(page, ...files);
  await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible();
};
const toAudio = (page: Page) => page.getByRole('tab', { name: 'Audio' }).click();
const saveKey = process.platform === 'darwin' ? 'Meta+s' : 'Control+s';

test('shows every tool with its controls while nothing is open', async ({ editor: page }) => {
  await toAudio(page);
  for (const { name } of soundTools) {
    await tool(page, name);
    await expect(page.getByText('Options appear here')).toHaveCount(0);
    await expect(page.locator('.options').locator('button, input, select').first()).toBeVisible();
  }
  for (const [name, button] of [['Compress and convert', 'Make Opus'], ['Trim, cut and paste', 'Keep only this part'], ['Volume', 'As loud as possible, undistorted'], ['Reverse and repeat', 'Reverse'], ['Ringtone', 'Save ringtone']]) {
    await tool(page, name);
    await expect(page.getByRole('button', { name: button, exact: true })).toBeDisabled();
  }
  await tool(page, 'Compress and convert');
  await expect(page.locator('.options')).not.toContainText(/About|The original/);
});

test('uses what was set with nothing open on the first sound', async ({ editor: page }) => {
  await toAudio(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'MP3', exact: true }).click();
  await tool(page, 'Details and tags');
  await field(page, 'Title', 'Early');
  await tool(page, 'Volume');
  await field(page, 'Change volume value', '-6');
  await tool(page, 'Speed');
  await tool(page, 'Volume');
  await expect(page.getByLabel('Change volume value', { exact: true })).toHaveValue('-6');
  await chooseSounds(page, { name: 'tone.wav', buffer: wav(4) });
  await expect(page.getByLabel('Change volume value', { exact: true })).toHaveValue('-6');
  await expect(page.getByRole('button', { name: 'Reset', exact: true })).toBeVisible();
  await tool(page, 'Compress and convert');
  await expect(page.getByRole('button', { name: 'MP3', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tool(page, 'Details and tags');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Early');
});

test('keeps format and data rate with each sound', async ({ editor: page }) => {
  await openTwo(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'MP3', exact: true }).click();
  await page.getByRole('button', { name: /^two\.wav/ }).click();
  await expect(page.getByRole('button', { name: 'Opus', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^one\.wav/ }).click();
  await expect(page.getByRole('button', { name: 'MP3', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('applies the change being tried when the tool or the sound is left', async ({ editor: page }) => {
  await openTwo(page);
  await tool(page, 'Speed');
  await field(page, 'Speed value', '200');
  await tool(page, 'Volume');
  await expect(page.locator('.document')).toContainText('0:02.0 edited');
  await field(page, 'Change volume value', '-6');
  await page.getByRole('button', { name: /^two\.wav/ }).click();
  await page.getByRole('button', { name: /^one\.wav/ }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.document')).toContainText('0:02.0 edited');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.document')).toContainText('0:04.0 original');
});

test('saves what is being tried, with the key too', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Speed');
  await field(page, 'Speed value', '200');
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press(saveKey)]);
  expect(download.suggestedFilename()).toBe('tone-edited.wav');
  await expect(page.getByRole('button', { name: 'Reset', exact: true })).toHaveCount(0);
  await field(page, 'Speed value', '50');
  expect((await listen(page, (await save(page)).bytes, 1)).seconds).toBeCloseTo(4, 1);
});

test('asks before closing a sound with changes that are not saved', async ({ editor: page }) => {
  await openTwo(page);
  const asked: string[] = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await tool(page, 'Volume');
  await field(page, 'Change volume value', '-6');
  await page.getByRole('button', { name: 'Close one.wav' }).click();
  expect(asked).toEqual(['Close one.wav without saving?']);
  await expect(page.getByRole('tab', { name: 'Audio 2' })).toBeVisible();
  await save(page);
  await page.getByRole('button', { name: 'Close one.wav' }).click();
  await page.getByRole('button', { name: 'Close two.wav' }).click();
  expect(asked).toHaveLength(1);
});

test('starts at a data rate near the source, and says when the result will be larger', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Compress and convert');
  await page.getByRole('button', { name: 'MP3', exact: true }).click();
  await page.getByLabel('Data rate').selectOption('64');
  await page.getByRole('button', { name: 'Make MP3' }).click();
  await expect(page.locator('.document')).toContainText('smaller', { timeout: 15_000 });
  const { bytes } = await save(page);
  await page.getByRole('button', { name: 'MP3', exact: true }).click();
  await page.getByLabel('Data rate').selectOption('160');
  await open(page, { name: 'small.mp3', buffer: bytes });
  await page.getByRole('button', { name: /^small\.mp3/ }).click();
  await expect(page.getByLabel('Data rate')).toHaveValue('64');
  await expect(page.getByText('larger than the original')).toHaveCount(0);
  await page.getByLabel('Data rate').selectOption('128');
  await expect(page.getByText('larger than the original')).toBeVisible();
});

test('says what removing silence does', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Remove silence');
  await page.getByRole('button', { name: 'Find and shorten pauses' }).click();
  await expect(page.getByText('No pauses that long and quiet were found.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await tool(page, 'Volume');
  await expect(page.locator('.document')).toContainText('0:04.0 original');
  const rate = 16_000;
  await open(page, { name: 'gap.wav', buffer: wavOf(Float32Array.from({ length: rate * 5 }, (_, i) => (i > rate && i < rate * 4 ? 0 : 0.4 * Math.sin((2 * Math.PI * 300 * i) / rate))), rate) });
  await page.getByRole('button', { name: /^gap\.wav/ }).click();
  await tool(page, 'Remove silence');
  await page.getByRole('button', { name: 'Find and shorten pauses' }).click();
  await expect(page.getByText(/^Takes out 0:02\.\d\./)).toBeVisible();
});

test('splits a short sound by a length that fits it', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Split into files');
  await page.getByRole('button', { name: 'By length' }).click();
  await expect(page.getByLabel('Seconds in each part')).toHaveValue('2');
  await expect(page.getByRole('button', { name: 'Save 2 files as zip' })).toBeEnabled();
});

test('selects everything, lets go, and removes a part with the keyboard', async ({ editor: page }) => {
  await openSound(page);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
  await expect(page.getByText('0:04.0 selected.')).toBeVisible();
  await page.keyboard.press('Delete'); // all of it can't go
  await expect(page.locator('.document')).toContainText('0:04.0 original');
  await page.keyboard.press('Escape');
  await expect(page.getByText('0:04.0 selected.')).toHaveCount(0);
  await field(page, 'Start', '1');
  await field(page, 'End', '2');
  await page.getByRole('slider', { name: 'Position' }).focus();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.document')).toContainText('0:03.0');
  await field(page, 'Start', '0');
  await field(page, 'End', '1');
  await page.getByRole('slider', { name: 'End of the selection' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('.document')).toContainText('0:02.0');
});

test('a change is heard while the slider is still moving', async ({ editor: page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { starts: number }, real = AudioBufferSourceNode.prototype.start;
    w.starts = 0;
    AudioBufferSourceNode.prototype.start = function (...a) { w.starts++; real.apply(this, a); };
  });
  await page.reload();
  await openSound(page, 8);
  await tool(page, 'Volume');
  await page.getByRole('button', { name: 'Play' }).click();
  const during = await page.getByRole('slider', { name: 'Change volume', exact: true }).evaluate(async (e: HTMLInputElement) => {
    const w = window as unknown as { starts: number };
    w.starts = 0;
    for (let i = 0; i < 20; i++) { e.value = String(-i); e.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 50)); }
    return w.starts;
  });
  expect(during).toBeGreaterThan(2);
  await expect(page.getByLabel('Change volume value', { exact: true })).toHaveValue('-19');
});

test('undoes and redoes a change while its tool is still open, and Reset takes it off', async ({ editor: page }) => {
  await openSound(page);
  await tool(page, 'Volume');
  const volume = page.getByLabel('Change volume value', { exact: true });
  await field(page, 'Change volume value', '-6');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(volume).toHaveValue('0');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(volume).toHaveValue('-6');
  await expect(page.locator('.document')).toContainText('edited');
  await expect(page.locator('.tools').getByRole('button', { name: 'Volume in use' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset', exact: true }).first().click();
  await expect(volume).toHaveValue('0');
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
});
