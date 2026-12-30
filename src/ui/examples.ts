import { openFiles } from './open';
import type { Tab } from './tabs.svelte';

/** Small files that come with the site, in `public/examples`, for trying the editor. */
export interface Example { tab: Tab; name: string; note: string; file: string; thumb?: string; /** A moving picture to show in place of `thumb`, except to people who asked for less movement. */ moving?: string }
export const examples: Example[] = [
  { tab: 'photo', name: 'Coastal cliffs', note: 'Photo, JPG', file: 'coastal-cliffs.jpg', thumb: 'coastal-cliffs-thumb.webp' },
  { tab: 'photo', name: 'Succulent', note: 'Tall photo, JPG', file: 'succulent.jpg', thumb: 'succulent-thumb.webp' },
  { tab: 'photo', name: 'Bouncing ball', note: 'Animated GIF', file: 'bouncing-ball.gif', thumb: 'bouncing-ball-thumb.webp', moving: 'bouncing-ball.gif' },
  { tab: 'video', name: 'Moon rocket', note: '10 seconds, no sound', file: 'moon-rocket.mp4', thumb: 'moon-rocket-thumb.webp' },
  { tab: 'audio', name: 'One small step', note: 'Speech with noise, MP3', file: 'one-small-step.mp3' },
  { tab: 'audio', name: 'Chopin waltz', note: 'Piano, MP3', file: 'chopin-waltz.mp3' },
  { tab: 'text', name: 'Packing list', note: 'Markdown', file: 'packing-list.md' },
  { tab: 'text', name: 'Planets', note: 'Table, CSV', file: 'planets.csv' },
  { tab: 'pdf', name: 'Weekend on the coast', note: '4 pages, with a form', file: 'coast-weekend.pdf', thumb: 'coast-weekend-thumb.webp' },
  { tab: 'zip', name: 'Coast trip', note: '5 files in 3 folders', file: 'coast-trip.zip' },
];

export async function openExample({ file }: Example) {
  const r = await fetch(new URL(`examples/${file}`, document.baseURI));
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  await openFiles([new File([await r.blob()], file)], true);
}
