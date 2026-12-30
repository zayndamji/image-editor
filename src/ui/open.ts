import { detectFormat, isOld, isSound, isVideo, type AudioFormat } from '../lib/files';
import { isText } from '../lib/text';
import { isZip } from '../lib/zip';
import { withPaths } from './dropped';
import { converting } from './converting-state.svelte';
import { pdfs } from './pdfs.svelte';
import { sounds } from './sounds.svelte';
import { editor } from './store.svelte';
import { tabs, type Tab } from './tabs.svelte';
import { texts } from './texts.svelte';
import { zips } from './zips.svelte';

/** Files named like these are never texts, so a damaged one is not opened as one. SVG is a picture written as text. */
const media = /\.(jpe?g|png|webp|avif|gif|bmp|ico|heic|heif|tiff?|jxl|psd|mp4|mov|m4v|mkv|webm|avi|wmv|flv|mpe?g|3gp|mp3|m4a|aac|ogg|opus|flac|wav|wma)$/i;

/**
 * Opens files of any kind, each in the tab it belongs to. `show` brings the first one on screen. Older videos are
 * converted first and then opened here again, with `made`. On the ZIP tab files join the ZIP, unless `apart` says that
 * they come from one or from another app, and belong in their own tabs.
 */
export async function openFiles(files: Iterable<File>, show = false, made = false, apart = false) {
  tabs.opening++;
  tabs.list = false; // the file is what to look at now
  try { await sort([...files], show, made, tabs.now === 'zip' && !apart && !made); } finally { tabs.opening--; }
}
async function sort(given: File[], show: boolean, made: boolean, packing: boolean) {
  const later = (file: File) => converting.add(file, show, (result, show) => openFiles([result], show, true));
  if (packing) {
    const zipped = await Promise.all(given.map(archive));
    const failed: string[] = [];
    for (const f of given.filter((_, i) => zipped[i])) failed.push(await zips.open(f, show || !failed.length));
    zips.add(withPaths(given.filter((_, i) => !zipped[i])));
    tabs.message = failed.filter(Boolean).join(' ');
    return;
  }
  const all = await Promise.all(given.map(async (file) => {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), format = detectFormat(head);
    // A file named .pdf goes to the PDF tab even when it is damaged, which then says so.
    const pdf = format === 'pdf' || (format === 'other' && /\.pdf$/i.test(file.name)), picture = !pdf && !isVideo(format) && !isSound(format) && format !== 'other';
    // Pictures dropped on the PDF tab become pages.
    // Documents such as .docx are ZIPs inside. No other tab opens them, so their parts can be looked at.
    const tab: Tab | null = isZip(head) ? 'zip' : pdf || (picture && tabs.now === 'pdf') ? 'pdf' : isVideo(format) ? 'video' : isSound(format) ? 'audio' : picture ? 'photo' : isText(head) && !media.test(file.name) ? 'text' : null;
    return { file, format, tab };
  }));
  const found = all.filter((f) => !isOld(f.format));
  for (const f of all) if (isOld(f.format)) later(f.file);
  if (!found.length) { tabs.message = ''; return; }
  const first = found.find((f) => f.tab);
  // Stay on this tab when it gets a file. Otherwise go where the files went.
  if (first && (show || !found.some((f) => f.tab === tabs.now))) tabs.now = first.tab!;

  const onlySound: File[] = [], older: File[] = [], failed = [...found.filter((f) => !f.tab).map((f) => `${f.file.name} is not a file this editor can open.`)];
  const pictures = found.filter((f) => f.tab === 'photo' || f.tab === 'video').map((f) => f.file);
  const toPages = found.filter((f) => f.tab === 'pdf' && f.format !== 'pdf' && !/\.pdf$/i.test(f.file.name)).map((f) => f.file);
  await Promise.all([
    (async () => { if (toPages.length) failed.push(await pdfs.addImages(toPages)); })(),
    (async () => {
      let one = show;
      for (const f of found) if (f.tab === 'pdf' && !toPages.includes(f.file)) { failed.push(await pdfs.open(f.file, one)); one = false; }
    })(),
    editor.open(pictures, show && pictures.includes(first!.file), onlySound, older).then((opened) => {
      if (made) for (const item of opened) item.fresh = true;
      failed.push(tabs.message);
    }),
    (async () => {
      let one = show;
      for (const f of found) {
        if (f.tab === 'audio') failed.push(await sounds.open(f.file, f.format as AudioFormat, one, made));
        else if (f.tab === 'text') failed.push(await texts.open(f.file, one));
        else if (f.tab === 'zip') failed.push(await zips.open(f.file, one));
        else continue;
        one = false;
      }
    })(),
  ]);
  for (const file of onlySound) {
    if (!editor.count('video') && tabs.now === 'video') tabs.now = 'audio';
    failed.push(await sounds.open(file, detectFormat(new Uint8Array(await file.slice(0, 1024).arrayBuffer())) === 'webm' ? 'ogg' : 'm4a', show, made));
  }
  for (const file of older) if (made) failed.push(`${file.name} could not be opened.`); else later(file);
  tabs.message = failed.filter(Boolean).join(' ');
}

const archive = async (f: File) => /(\.(zip|cbz)|^[^.]*)$/i.test(f.name) && isZip(new Uint8Array(await f.slice(0, 4).arrayBuffer()));
