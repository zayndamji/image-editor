import { detectFormat, isSound, isVideo, type AudioFormat } from '../lib/files';
import { isText } from '../lib/text';
import { isZip } from '../lib/zip';
import { pdfs } from './pdfs.svelte';
import { sounds } from './sounds.svelte';
import { editor } from './store.svelte';
import { tabs, type Tab } from './tabs.svelte';
import { texts } from './texts.svelte';
import { zips } from './zips.svelte';

/** Opens files of any kind, each in the tab it belongs to. `show` brings the first one on screen. */
export async function openFiles(files: Iterable<File>, show = false) {
  // A ZIP shows its list. Documents that are ZIPs inside, such as .docx, are told apart by name.
  const all = [...files], archive = await firstZip(all), zipFailed = archive ? await zips.open(archive) : '';
  if (archive && all.length === 1) return void (tabs.message = zipFailed);
  const found = await Promise.all(all.filter((f) => f !== archive).map(async (file) => {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), format = detectFormat(head);
    // A file named .pdf goes to the PDF tab even when it is damaged, which then says so.
    const pdf = format === 'pdf' || (format === 'other' && /\.pdf$/i.test(file.name)), picture = !pdf && !isVideo(format) && !isSound(format) && format !== 'other';
    // Pictures dropped on the PDF tab become pages.
    const tab: Tab | null = pdf || (picture && tabs.now === 'pdf') ? 'pdf' : isVideo(format) ? 'video' : isSound(format) ? 'audio' : picture ? 'photo' : isText(head) ? 'text' : null;
    return { file, format, tab };
  }));
  const first = found.find((f) => f.tab);
  // Stay on this tab when it gets a file. Otherwise go where the files went.
  if (first && (show || !found.some((f) => f.tab === tabs.now))) tabs.now = first.tab!;

  const onlySound: File[] = [], failed = [zipFailed, ...found.filter((f) => !f.tab).map((f) => `${f.file.name} is not a file this editor can open.`)];
  const pictures = found.filter((f) => f.tab === 'photo' || f.tab === 'video').map((f) => f.file);
  const toPages = found.filter((f) => f.tab === 'pdf' && f.format !== 'pdf' && !/\.pdf$/i.test(f.file.name)).map((f) => f.file);
  await Promise.all([
    (async () => { if (toPages.length) failed.push(await pdfs.addImages(toPages)); })(),
    (async () => {
      let one = show;
      for (const f of found) if (f.tab === 'pdf' && !toPages.includes(f.file)) { failed.push(await pdfs.open(f.file, one)); one = false; }
    })(),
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

async function firstZip(files: File[]): Promise<File | undefined> {
  for (const f of files) if (/(\.(zip|cbz)|^[^.]*)$/i.test(f.name) && isZip(new Uint8Array(await f.slice(0, 4).arrayBuffer()))) return f;
}
