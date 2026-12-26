// Downloads the 20 test photos from https://picsum.photos. Run: npm run photos
// They are by Unsplash photographers and are not part of this repository.
import { existsSync, writeFileSync } from 'node:fs';

/** Picsum id, width, height, and a query or file type. Large, small, tall, wide, square, grey and WebP. */
export const photos = [
  [0, 5000, 3333], [3, 5000, 3333], [22, 4434, 3729], [23, 3887, 4899], [24, 4855, 1803],
  [28, 4928, 3264], [31, 3264, 4912], [40, 4106, 2806], [67, 2848, 4288], [95, 2048, 2048],
  [10, 2500, 1667], [16, 2500, 1667], [57, 2448, 3264], [83, 2560, 1920], [75, 1999, 2998],
  [30, 1280, 901], [41, 1280, 805], [53, 1280, 1280], [88, 1280, 1707, 'grayscale'], [100, 2500, 1656, 'webp'],
].map(([id, w, h, kind]) => ({
  name: `${String(id).padStart(3, '0')}-${w}x${h}${kind === 'grayscale' ? '-grey' : ''}.${kind === 'webp' ? 'webp' : 'jpg'}`,
  url: `https://picsum.photos/id/${id}/${w}/${h}.${kind === 'webp' ? 'webp' : 'jpg'}${kind === 'grayscale' ? '?grayscale' : ''}`,
}));

if (process.argv[1] === import.meta.filename) {
  const missing = photos.filter((p) => !existsSync(new URL(p.name, import.meta.url)));
  while (missing.length) {
    await Promise.all(missing.splice(0, 4).map(async ({ name, url }) => {
      const r = await fetch(url);
      if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw new Error(`${name}: ${r.status}`);
      writeFileSync(new URL(name, import.meta.url), Buffer.from(await r.arrayBuffer()));
      console.log(name);
    }));
  }
}
