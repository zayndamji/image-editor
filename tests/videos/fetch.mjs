// Downloads real test videos from samplelib.com, which lets anyone use them freely. Git ignores the files.
import { existsSync, writeFileSync } from 'node:fs';

await Promise.all(['mp4/sample-5s.mp4', 'mp4/sample-10s.mp4', 'mp4/sample-10s-2160p.mp4', 'vertical/sample-vertical-15s.mp4', 'webm/sample-10s.webm'].map(async (path) => {
  const file = new URL(path.split('/')[1], import.meta.url);
  if (existsSync(file)) return;
  const r = await fetch(`https://samplelib.com/${path}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  writeFileSync(file, new Uint8Array(await r.arrayBuffer()));
}));
