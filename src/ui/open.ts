import { detectFormat, isSound, isVideo, type AudioFormat } from '../lib/files';
import { isText } from '../lib/text';
import { sounds } from './sounds.svelte';
import { editor } from './store.svelte';
import { tabs, type Tab } from './tabs.svelte';
import { texts } from './texts.svelte';

/** Opens files of any kind, each in the tab it belongs to. `show` brings the first one on screen. */
export async function openFiles(files: Iterable<File>, show = false) {
  const found = await Promise.all([...files].map(async (file) => {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), format = detectFormat(head);
    const tab: Tab | null = isVideo(format) ? 'video' : isSound(format) ? 'audio' : format !== 'other' ? 'photo' : isText(head) ? 'text' : null;
    return { file, format, tab };
  }));
  const first = found.find((f) => f.tab);
  // Stay on this tab when it gets a file. Otherwise go where the files went.
  if (first && (show || !found.some((f) => f.tab === tabs.now))) tabs.now = first.tab!;

  const onlySound: File[] = [], failed = found.filter((f) => !f.tab).map((f) => `${f.file.name} is not a file this editor can open.`);
  const pictures = found.filter((f) => f.tab === 'photo' || f.tab === 'video').map((f) => f.file);
  await Promise.all([
    editor.open(pictures, show && pictures.includes(first!.file), onlySound).then(() => { failed.push(tabs.message); }),
    (async () => {
      let one = show;
      for (const f of found) {
        if (f.tab === 'audio') failed.push(await sounds.open(f.file, f.format as AudioFormat, one));
        else if (f.tab === 'text') failed.push(await texts.open(f.file, one));
        else continue;
        one = false;
      }
    })(),
  ]);
  for (const file of onlySound) {
    if (!editor.count('video') && tabs.now === 'video') tabs.now = 'audio';
    failed.push(await sounds.open(file, detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer())) === 'webm' ? 'ogg' : 'm4a', show));
  }
  tabs.message = failed.filter(Boolean).join(' ');
}
