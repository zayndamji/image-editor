import { openFiles } from './open';
import type { Tab } from './tabs.svelte';

/** Small files that come with the site, in `public/examples`, for trying the editor. */
export interface Example { tab: Tab; name: string; note: string; file: string; thumb?: string }
export const examples: Example[] = [
  { tab: 'photo', name: 'Forest stream', note: 'Photo, JPG', file: 'forest-stream.jpg', thumb: 'forest-stream-thumb.webp' },
  { tab: 'photo', name: 'Grapes', note: 'Tall photo, JPG', file: 'grapes.jpg', thumb: 'grapes-thumb.webp' },
  { tab: 'photo', name: 'Bouncing ball', note: 'Animated GIF', file: 'bouncing-ball.gif', thumb: 'bouncing-ball-thumb.webp' },
  { tab: 'video', name: 'Coast and forest', note: '9 seconds, with music', file: 'coast-and-forest.mp4', thumb: 'coast-and-forest-thumb.webp' },
  { tab: 'audio', name: 'Morning steps', note: 'Melody, MP3', file: 'morning-steps.mp3' },
  { tab: 'text', name: 'Packing list', note: 'Markdown', file: 'packing-list.md' },
  { tab: 'text', name: 'Planets', note: 'Table, CSV', file: 'planets.csv' },
  { tab: 'pdf', name: 'Coastal walk', note: '3 pages, with a form', file: 'coastal-walk.pdf', thumb: 'coastal-walk-thumb.webp' },
];

export async function openExample({ file }: Example) {
  const r = await fetch(new URL(`examples/${file}`, document.baseURI));
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  await openFiles([new File([await r.blob()], file)], true);
}
