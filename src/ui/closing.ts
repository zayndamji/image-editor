import { pdfs, type PdfFile } from './pdfs.svelte';
import { sounds, type Sound } from './sounds.svelte';
import { editor, type Item } from './store.svelte';
import { texts, type TextFile } from './texts.svelte';
import { zips, type ZipFile } from './zips.svelte';

// Closing a file asks first when something in it would be lost.
const ask = (name: string, loses: boolean) => !loses || confirm(`Close ${name} without saving?`);
export function closePicture(i: Item) { if (ask(i.name, i.unsaved || (editor.trying && i === editor.selected))) editor.remove(i); }
export function closeSound(s: Sound) { if (ask(s.name, s.unsaved)) sounds.remove(s); }
export function closeText(f: TextFile) { if (ask(f.name || 'untitled.txt', f.changed && !!f.text)) texts.remove(f); }
export function closePdf(f: PdfFile) { if (ask(f.name, f.saved === null || (f.changed && f.canUndo))) pdfs.remove(f); }
export function closeZip(z: ZipFile) { if (ask(z.name, z.changed && z.items.length > 0)) zips.remove(z); }
