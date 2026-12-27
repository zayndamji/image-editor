import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, open } from './helpers';

// phone.mov is upright at 240 x 320 only after its turn is applied, 4 seconds long, with sound and a location. Its left side is red.
export const fixture = async (name: string) => ({ name, buffer: await readFile(new URL(`../fixtures/${name}`, import.meta.url)) });
export const openVideo = async (page: Page, name: string) => { await open(page, await fixture(name)); await expect(page.getByRole('slider', { name: 'Position' })).toBeVisible({ timeout: 20_000 }); }; // older ones are converted first

/** Plays a saved video in the page: its size, length, sound and colour at points of the frame at `time`. */
export async function watch(page: Page, bytes: Buffer, time = 0.5, ...points: [number, number][]) {
  return page.evaluate(async ({ data, time, points }) => {
    const v = document.createElement('video'), raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    v.muted = true;
    v.src = URL.createObjectURL(new Blob([raw], { type: 'video/mp4' }));
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error(v.error!.message)); });
    v.currentTime = time;
    await new Promise((ok) => { v.onseeked = ok; });
    const c = new OffscreenCanvas(v.videoWidth, v.videoHeight), x = c.getContext('2d')!;
    // The browser can say it has moved a moment before it has the frame, and then draws nothing at all.
    for (let i = 0; i < 100; i++) {
      x.drawImage(v, 0, 0);
      if (x.getImageData(0, 0, 1, 1).data[3]) break;
      await new Promise((ok) => setTimeout(ok, 20));
    }
    const sound = raw.length < 5e6 && new TextDecoder('latin1').decode(raw).includes('mp4a');
    return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, sound, at: points.map(([u, w]) => [...x.getImageData(u * c.width, w * c.height, 1, 1).data]) };
  }, { data: bytes.toString('base64'), time, points });
}
export const red = ([r, g, b]: number[]) => r > 170 && g < 50 && b < 50;

/** The pitch-independent parts of a sound: its length and how loud its loudest moment is. */
export const hear = (page: Page, bytes: Buffer) => page.evaluate(async (data) => {
  const b = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  let most = 0;
  for (const v of b.getChannelData(0).subarray(9600, -9600)) most = Math.max(most, Math.abs(v));
  return { seconds: b.duration, level: most };
}, bytes.toString('base64'));
