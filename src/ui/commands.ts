import Check from '@lucide/svelte/icons/check';
import CircleX from '@lucide/svelte/icons/circle-x';
import Copy from '@lucide/svelte/icons/copy';
import FolderOpen from '@lucide/svelte/icons/folder-open';
import Keyboard from '@lucide/svelte/icons/keyboard';
import Moon from '@lucide/svelte/icons/moon';
import Play from '@lucide/svelte/icons/play';
import Plus from '@lucide/svelte/icons/plus';
import Redo from '@lucide/svelte/icons/redo-2';
import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
import Save from '@lucide/svelte/icons/save';
import SettingsIcon from '@lucide/svelte/icons/settings';
import Sun from '@lucide/svelte/icons/sun';
import SunMoon from '@lucide/svelte/icons/sun-moon';
import Undo from '@lucide/svelte/icons/undo-2';
import type { Component } from 'svelte';
import { fileSize, formatName, type Output } from '../lib/files';
import { fonts } from '../lib/fonts';
import { fitRatio, flip, orientedSize, setAngle, turnLeft, turnRight } from '../lib/geometry';
import { beside } from '../lib/places';
import { presets } from '../lib/presets';
import { match, readRequests, type AdjustKey, type EffectKey, type Request, type Target } from '../lib/requests';
import type { SoundFormat } from '../lib/sound';
import { changeCase, changeLines, numberLines, removeAccents } from '../lib/text';
import { timeText } from '../lib/video';
import { about } from './about';
import { pdfTools, soundTools, textTools, zipTools } from './catalog';
import { closePdf, closePicture, closeSound, closeText, closeZip } from './closing';
import { cropAll } from './crop';
import { goTo } from './go-to';
import { tabIcons, toolIcons } from './icons';
import { pdfs } from './pdfs.svelte';
import { player } from './player.svelte';
import { remember } from './remember.svelte';
import { soundPlayer, sounds } from './sounds.svelte';
import { editor } from './store.svelte';
import { tabNames, tabs, type Tab } from './tabs.svelte';
import { texts } from './texts.svelte';
import { toolsFor, type ToolId } from './tools';
import { zips } from './zips.svelte';

/** One thing the command bar can do. */
export interface Command {
  /** Stays the same between visits, to list recent ones. */
  id: string; name: string; icon: Component<{ size?: number; strokeWidth?: number }>;
  words?: string[];
  /** A line under the name. */
  note?: string;
  /** On the right: its value now, its tab or its key. */
  now?: string; keys?: string;
  /** Why it can't be used at the moment. */
  off?: string;
  /** What has to be typed first. `say` makes a request of it. */
  ask?: { hint: string; say: (value: string) => string };
  run?: () => unknown;
  /** Whether Undo takes it back, so the bar offers that afterwards. */
  undo?: boolean;
  /** Not kept among the recent ones. */
  brief?: boolean;
}

const lists = { photo: () => toolsFor('photo'), video: () => toolsFor('video'), audio: () => soundTools, text: () => textTools, pdf: () => pdfTools, zip: () => zipTools };
const need: Record<Tab, string> = { photo: 'Open an image first', video: 'Open a video first', audio: 'Open a sound first', text: 'Open a text first', pdf: 'Open a PDF first', zip: 'Open a ZIP first' };
const store = () => (tabs.now === 'audio' ? sounds : tabs.now === 'text' ? texts : tabs.now === 'pdf' ? pdfs : tabs.now === 'zip' ? zips : editor);
export const undoLast = () => store().undo();

const photoKinds: Target[] = ['jpeg', 'png', 'webp', 'avif', 'jxl', 'tiff', 'gif', 'bmp', 'ico'], videoKinds: Target[] = ['mp4', 'webm', 'av1', 'mov', 'mkv', 'gif', 'webp'], soundKinds: Target[] = ['opus', 'mp3', 'm4a', 'wav', 'flac'];
const targetName = (t: Target) => (t === 'av1' ? 'WebM, AV1' : t === 'opus' ? 'Opus' : formatName[t as Output]);
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const shown: Record<EffectKey, string> = { blur: 'blur', sharpen: 'sharpening', pixelate: 'pixels', noise: 'grain', vignette: 'vignette', glow: 'glow' };
const limits: Partial<Record<AdjustKey, number>> = { hue: 180 };

/** The tab a request is for: the one on screen if it can do it, or else the first that can. */
function placeFor(able: Tab[]): Tab | null { return able.includes(tabs.now) ? tabs.now : able[0] ?? null; }
/** Edits the photo or video of a tab, with the tool for it open, so the person sees where the option lives. */
function edits(tab: Tab, tool: ToolId, run: () => void) { return () => { goTo(tab, tool); run(); }; }

/** Turns a request into a command that says exactly what it will do. */
export function act(r: Request): Command | null {
  const picture = placeFor(['photo', 'video']) as 'photo' | 'video', elsewhere = (tab: Tab) => (tab === tabs.now ? undefined : tabNames[tab]);
  const item = () => editor.subject;
  const make = (tab: Tab, tool: string, name: string, run: () => unknown, more: Partial<Command> = {}): Command => ({ id: `say ${name}`, name, icon: toolIcons[tab][tool], now: elsewhere(tab), run, undo: true, ...more });
  const file = (tab: 'photo' | 'video' | 'audio') => ((tab === 'audio' ? sounds.items.length : editor.count(tab)) ? undefined : need[tab]);
  switch (r.do) {
    case 'convert': {
      const tab = placeFor([...(photoKinds.includes(r.to) ? ['photo' as const] : []), ...(videoKinds.includes(r.to) ? ['video' as const] : []), ...(soundKinds.includes(r.to) ? ['audio' as const] : [])]);
      if (!tab) return null;
      return make(tab, 'convert', `Convert to ${targetName(r.to)}`, () => {
        goTo(tab, 'convert');
        if (tab === 'audio') sounds.subject.choose({ convert: true, format: r.to as SoundFormat });
        else if (tab === 'video') editor.choose({ convert: true, video: { ...editor.settings.video, format: r.to as 'mp4' } });
        else editor.choose({ convert: true, format: r.to as Output });
      }, { note: 'Changes the kind of file and keeps the quality high' });
    }
    case 'size': return make(picture, 'compress', `Compress to under ${fileSize(r.bytes)}`, () => {
      goTo(picture, 'compress');
      if (picture === 'video') editor.choose({ smaller: true, video: { ...editor.settings.video, mode: 'size', targetMB: r.bytes / 1e6 } });
      else editor.choose({ smaller: true, mode: 'size', targetKB: r.bytes / 1e3 });
    }, { note: 'Lowers the quality as far as needed' });
    case 'quality': return make(picture, 'compress', `Compress to quality ${r.value}`, () => {
      goTo(picture, 'compress');
      if (picture === 'video') { editor.choose({ smaller: true, video: { ...editor.settings.video, mode: 'quality' } }); editor.setVideo({ quality: r.value }); }
      else { editor.choose({ smaller: true, mode: 'quality', lossless: false }); editor.set({ quality: r.value }); }
    });
    case 'resize': {
      const name = r.by === 'exact' ? `Resize to ${r.value} × ${r.height} px` : r.by === 'percent' ? `Resize to ${r.value}%` : `Resize to ${r.value} px ${r.by === 'width' ? 'wide' : 'high'}`;
      return make(picture, 'resize', name, edits(picture, 'resize', () => editor.edit('resize', (d) => ({ ...d, resize: { ...d.resize, mode: r.by, value: r.value, ...(r.by === 'exact' && { height: r.height, fit: d.resize.fit ?? 'cover' }) } }))), { note: r.by === 'exact' ? 'What doesn’t fit is cut off. Choose otherwise in Resize' : 'Keeps the shape' });
    }
    case 'crop': {
      const tab = r.circle ? 'photo' : picture;
      return make(tab, 'crop', `Crop to ${r.name}`, edits(tab, 'crop', () => {
        const i = item(), { w, h } = orientedSize(i.w, i.h, editor.view(i).shape.turns);
        editor.edit('crop', (d) => ({ ...d, shape: { ...d.shape, circle: !!r.circle } }));
        cropAll(i, fitRatio(r.ratio, w, h, editor.view(i).shape.angle), r.ratio);
      }), { note: 'The largest that fits. Drag it to move it' });
    }
    case 'turn': return make(picture, 'rotate', r.quarters === 2 ? 'Turn upside down' : `Turn ${r.quarters === 1 ? 'right' : 'left'}`, edits(picture, 'rotate', () => editor.edit(`turn-${Date.now()}`, (d, i) => ({ ...d, shape: r.quarters === 3 ? turnLeft(d.shape, i.w, i.h) : r.quarters === 1 ? turnRight(d.shape, i.w, i.h) : turnRight(turnRight(d.shape, i.w, i.h), i.w, i.h) }))));
    case 'tilt': return make(picture, 'rotate', `Straighten by ${r.angle}°`, edits(picture, 'rotate', () => editor.edit('angle', (d, i) => ({ ...d, shape: setAngle(d.shape, d.shape, r.angle, i.w, i.h) }))));
    case 'flip': return make(picture, 'rotate', r.axis === 'h' ? 'Flip across' : 'Flip top to bottom', edits(picture, 'rotate', () => editor.edit(`flip-${Date.now()}`, (d, i) => ({ ...d, shape: flip(d.shape, r.axis, i.w, i.h) }))));
    case 'trim': {
      const tab = placeFor(['video', 'audio']) as 'video' | 'audio', length = tab === 'video' ? (editor.count('video') && tabs.now === 'video' ? item().video!.info.duration : null) : sounds.chosen?.seconds ?? null;
      const end = r.less !== undefined && length !== null ? length - r.less : r.to;
      const name = r.less !== undefined ? `Cut off the last ${r.less} s` : r.to === null ? `Cut off the first ${timeText(r.from)}` : `Keep ${timeText(r.from)} to ${timeText(r.to)}`;
      const off = tab !== tabs.now ? 'Open a video or sound first' : file(tab) ?? (length !== null && (r.from >= length || (end !== null && end <= r.from)) ? `It is only ${timeText(length)} long` : undefined);
      return make(tab, tab === 'video' ? 'trim' : 'cut', name, () => {
        const to = end === null || end >= length! ? null : end;
        goTo(tab, tab === 'video' ? 'trim' : 'cut');
        if (tab === 'audio') return sounds.chosen!.apply({ type: 'keep', from: r.from, to: to ?? length! });
        const i = item();
        editor.edit('clip-trim', (d, o) => (o === i ? { ...d, clip: { ...d.clip, start: r.from, end: to } } : d));
        player.seek(r.from);
      }, { off });
    }
    case 'adjust': {
      const most = limits[r.key] ?? 100, now = editor.view(item()).adjust[r.key], value = Math.max(-most, Math.min(most, r.by === undefined ? r.value! : now + r.by));
      return make(picture, 'adjust', `Set ${r.key} to ${value}`, edits(picture, 'adjust', () => editor.edit(`adjust-${r.key}`, (d) => ({ ...d, adjust: { ...d.adjust, [r.key]: value } }))), { note: `Now ${now}. From ${-most} to ${most}` });
    }
    case 'effect': return make(picture, 'effects', `Set ${shown[r.key]} to ${r.value}`, edits(picture, 'effects', () => editor.edit(`effects-${r.key}`, (d) => ({ ...d, effects: { ...d.effects, [r.key]: r.value } }))));
    case 'speed': {
      const tab = placeFor(['video', 'audio']) as 'video' | 'audio', [least, most] = tab === 'video' ? [25, 400] : [50, 200], percent = Math.max(least, Math.min(most, r.percent));
      return make(tab, 'speed', `Play at ${percent / 100}× speed`, () => {
        goTo(tab, 'speed');
        if (tab === 'audio') sounds.chosen!.apply({ type: 'speed', percent }); else editor.edit('clip-speed', (d) => ({ ...d, clip: { ...d.clip, speed: percent } }));
      }, { off: tab !== tabs.now ? 'Open a video or sound first' : file(tab), note: percent === r.percent ? undefined : `The ${percent < r.percent ? 'most' : 'least'} is ${percent / 100}×` });
    }
    case 'volume': {
      const tab = placeFor(['video', 'audio']) as 'video' | 'audio', db = Math.max(-30, Math.min(tab === 'video' ? 20 : 30, r.db));
      return make(tab, tab === 'video' ? 'sound' : 'volume', `Make it ${Math.abs(db)} dB ${db < 0 ? 'quieter' : 'louder'}`, () => {
        goTo(tab, tab === 'video' ? 'sound' : 'volume');
        if (tab === 'audio') sounds.chosen!.apply({ type: 'volume', db }); else editor.edit('clip-volume', (d) => ({ ...d, clip: { ...d.clip, volume: db, mute: false } }));
      }, { off: db ? (tab !== tabs.now ? 'Open a video or sound first' : file(tab)) : 'That changes nothing' });
    }
    case 'mute': return make('video', 'sound', 'Remove the sound', edits('video', 'sound', () => editor.edit('clip-mute', (d) => ({ ...d, clip: { ...d.clip, mute: true } }))), { off: file('video') });
    case 'text': return make(picture, 'text', `Add the text “${r.text}”`, edits(picture, 'text', () => {
      const id = Date.now();
      editor.edit(`text-${id}`, (d) => ({ ...d, text: [...d.text, { id, text: r.text, ...beside(d.text.filter((t) => !t.repeat), 0.5, 0.5), size: 10, color: '#ffffff', opacity: 100, angle: 0, font: fonts[0][0], bold: true, outline: false, repeat: false }] }));
    }), { off: file(picture), brief: true });
  }
}

/** What the open file is changed with by typing a value. */
function values(): Command[] {
  const now = tabs.now, out: Command[] = [], video = now === 'video';
  const add = (id: string, name: string, tool: string, hint: string, say: (v: string) => string, words: string[] = [], value?: string | number) => out.push({ id: `ask ${id}`, name, icon: toolIcons[now][tool], words, ask: { hint, say }, ...(value !== undefined && { now: String(value) }) });
  if (now === 'photo' || video) {
    const item = editor.subject, d = editor.view(item), s = item.asks;
    add('size', 'Set the largest file size', 'compress', '500 KB or 2 MB', (v) => (/[a-z]/i.test(v) ? v : `${v} ${video ? 'mb' : 'kb'}`), ['target size', 'limit', 'smaller than', 'compress to']);
    add('quality', 'Set the quality', 'compress', '1 to 100', (v) => `quality ${v}`, ['compress'], s.smaller ? (video ? s.video.quality : s.quality) : 'full');
    add('width', 'Set the width', 'resize', '1200, or 1920 × 1080', (v) => (/[x×]/.test(v) ? v : `width ${v}`), ['resize', 'pixels', 'scale']);
    add('height', 'Set the height', 'resize', '800', (v) => `height ${v}`, ['resize', 'pixels', 'scale']);
    add('percent', 'Resize by a percentage', 'resize', '50', (v) => `resize ${v.replace('%', '')}%`, ['scale']);
    add('ratio', 'Crop to a shape', 'crop', '16:9', (v) => `crop ${v}`, ['aspect ratio']);
    add('tilt', 'Straighten', 'rotate', 'Degrees, such as 3 or -2', (v) => `straighten ${v}`, ['tilt', 'level', 'angle'], `${d.shape.angle}°`);
    for (const key of ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'saturation', 'warmth', 'whites', 'blacks', 'vibrance', 'tint', 'hue'] as const) add(key, `Set ${key}`, 'adjust', `${-(limits[key] ?? 100)} to ${limits[key] ?? 100}`, (v) => `${key} ${v}`, ['color', 'light', 'adjust'], d.adjust[key]);
    for (const [key, word] of [['blur', 'blur'], ['sharpen', 'sharpen'], ['pixelate', 'pixelate'], ['noise', 'grain'], ['vignette', 'vignette'], ['glow', 'glow']] as const) add(key, `Set ${shown[key]}`, 'effects', '0 to 100', (v) => `${word} ${v}`, [word], d.effects[key]);
    add('text', 'Add text', 'text', 'What it should say', (v) => `add text "${v.replace(/["“”]/g, '')}"`, ['write', 'caption', 'label', 'title']);
  }
  if (video || now === 'audio') {
    add('trim', 'Trim', video ? 'trim' : 'cut', '0:05 to 0:20', (v) => `trim ${v}`, ['cut', 'shorten', 'keep']);
    add('speed', 'Set the speed', 'speed', '1.5', (v) => `speed ${v.replace(/x|×/i, '')}x`, ['faster', 'slower'], video ? `${editor.view(editor.subject).clip.speed / 100}×` : undefined);
    add('volume', 'Change the volume', video ? 'sound' : 'volume', 'dB, such as 6 or -3', (v) => `volume ${v}`, ['louder', 'quieter']);
  }
  return out;
}

/** Edits of one step, without a value. */
function quick(): Command[] {
  const now = tabs.now, out: Command[] = [];
  const add = (id: string, name: string, tool: string, run: () => unknown, words: string[] = [], more: Partial<Command> = {}) => out.push({ id: `do ${id}`, name, icon: toolIcons[now][tool], words, run, undo: true, ...more });
  const say = (id: string, r: Request, words: string[] = []) => { const c = act(r); if (c) out.push({ ...c, id: `do ${id}`, words, note: undefined }); };
  if (now === 'photo' || now === 'video') {
    say('left', { do: 'turn', quarters: 3 }, ['rotate left']); say('right', { do: 'turn', quarters: 1 }, ['rotate right']); say('over', { do: 'turn', quarters: 2 }, ['rotate 180']);
    say('across', { do: 'flip', axis: 'h' }, ['mirror', 'horizontal']); say('down', { do: 'flip', axis: 'v' }, ['vertical', 'mirror']);
    say('square', { do: 'crop', ratio: 1, name: 'a square' }, ['1:1', 'Instagram']);
    if (now === 'photo') say('circle', { do: 'crop', ratio: 1, name: 'a circle', circle: true }, ['round', 'avatar']);
    for (const [name, ratio, words] of [['16:9', 16 / 9, ['wide', 'YouTube']], ['9:16', 9 / 16, ['tall', 'story', 'TikTok']], ['4:5', 4 / 5, ['portrait']]] as const) say(name, { do: 'crop', ratio, name }, [...words]);
    for (const to of now === 'photo' ? photoKinds : videoKinds) say(`to ${to}`, { do: 'convert', to }, ['format', 'save as']);
    const set = (change: object) => editor.edit(`effects-${Object.keys(change)}`, (d) => ({ ...d, effects: { ...d.effects, ...change } }));
    for (const p of presets) add(`filter ${p.id}`, `Use the ${p.name} filter`, 'looks', () => { goTo(now, 'looks'); set({ preset: p.id }); }, ['look', 'preset']);
    for (const [look, name] of [['grayscale', 'Make it grayscale'], ['sepia', 'Make it sepia'], ['invert', 'Invert the colors']] as const) add(look, name, 'looks', () => { goTo(now, 'looks'); set({ look }); }, look === 'grayscale' ? ['black and white', 'gray', 'filter'] : ['filter', 'negative']);
    if (now === 'video') say('mute', { do: 'mute' }, ['mute', 'silent']);
  } else if (now === 'audio') {
    const off = sounds.chosen ? undefined : need.audio;
    for (const to of soundKinds) say(`to ${to}`, { do: 'convert', to }, ['format', 'save as']);
    const op = (id: string, name: string, tool: string, o: Parameters<NonNullable<typeof sounds.chosen>['apply']>[0], words: string[]) => add(id, name, tool, () => { goTo('audio', tool); sounds.chosen!.apply(o); }, words, { off });
    op('level', 'Make it as loud as possible', 'volume', { type: 'level' }, ['normalize', 'louder', 'boost']);
    op('backwards', 'Play it backwards', 'reverse', { type: 'reverse' }, ['reverse']);
    op('fades', 'Fade in and out over 2 s', 'fade', { type: 'fade', in: 2, out: 2 }, ['smooth start', 'ending']);
    add('smaller', 'Compress the sound', 'shrink', () => { goTo('audio', 'shrink'); sounds.subject.choose({ smaller: true }); }, ['smaller', 'reduce file size']);
  } else if (now === 'text') {
    const off = texts.chosen ? undefined : need.text;
    const change = (id: string, name: string, tool: string, run: (t: string) => string, whole: boolean, words: string[]) => add(id, name, tool, () => { goTo('text', tool); texts.chosen!.change(run, whole); }, words, { off });
    change('sort', 'Sort the lines A to Z', 'lines', (t) => changeLines(t, 'sort'), true, ['order', 'alphabetical']);
    change('unique', 'Remove repeated lines', 'lines', (t) => changeLines(t, 'unique'), true, ['duplicates', 'dedupe']);
    change('empty', 'Remove empty lines', 'lines', (t) => changeLines(t, 'empty'), true, ['blank']);
    change('trim', 'Remove spaces at both ends of lines', 'lines', (t) => changeLines(t, 'trim'), true, ['whitespace']);
    change('number', 'Number the lines', 'lines', numberLines, true, ['count']);
    change('accents', 'Remove accents', 'lines', removeAccents, false, ['diacritics']);
    for (const [id, name] of [['upper', 'Change to UPPER CASE'], ['lower', 'Change to lower case'], ['title', 'Change to Title Case'], ['sentence', 'Change to sentence case']] as const) change(id, name, 'case', (t) => changeCase(t, id), false, ['capitals', 'uppercase', 'lowercase', 'case']);
  } else if (now === 'zip') {
    const zip = zips.chosen, off = zip ? undefined : need.zip;
    add('take all', 'Take all files out', 'extract', () => { goTo('zip', 'extract'); return zips.extract(zip!.items); }, ['unzip', 'extract all', 'unpack', 'save all'], { off: off ?? (zip!.locked ? 'Type its password first' : undefined), undo: false });
    add('small', 'Pack the ZIP as small as possible', 'compress', () => { goTo('zip', 'compress'); zip!.change({ level: 'small' }); }, ['smaller', 'compress', 'best'], { off });
    add('check', 'Check that all files are whole', 'details', () => { goTo('zip', 'details'); return zips.check(zip!); }, ['test', 'damaged'], { off, undo: false });
  } else {
    const file = pdfs.chosen, off = file ? undefined : need.pdf, all = () => file!.state.pages.map((p) => p.id);
    add('turn pages', 'Turn all pages right', 'pages', () => { goTo('pdf', 'pages'); file!.turn(90, new Set(all())); }, ['rotate'], { off });
    add('select pages', 'Select all pages', 'pages', () => { goTo('pdf', 'pages'); file!.select(all()); }, [], { off, undo: false });
  }
  return out;
}

/** Things to do with files and the app itself. */
function actions(mac: boolean, choose: () => void): Command[] {
  const s = store(), now = tabs.now, cmd = mac ? '⌘' : 'Ctrl ', count = s.items.length, plural = now === 'photo' ? 'images' : now === 'video' ? 'videos' : now === 'audio' ? 'sounds' : now === 'text' ? 'texts' : now === 'pdf' ? 'PDFs' : 'ZIPs';
  const steps = now === 'audio' ? sounds.chosen : now === 'text' ? texts.chosen : now === 'pdf' ? pdfs.chosen : now === 'zip' ? zips.chosen : editor;
  const file = now === 'audio' ? sounds.chosen : now === 'text' ? texts.chosen : now === 'pdf' ? pdfs.chosen : now === 'zip' ? zips.chosen : editor.selected, off = file ? undefined : need[now];
  const list: Command[] = [
    { id: 'open', name: 'Open files', icon: FolderOpen, keys: `${cmd}O`, words: ['choose', 'add', 'import', 'upload', 'new'], run: choose },
    { id: 'save', name: 'Save', icon: Save, keys: `${cmd}S`, words: ['download', 'export'], off, run: () => s.save() },
    { id: 'undo', name: 'Undo', icon: Undo, keys: `${cmd}Z`, words: ['back', 'revert'], off: file && !steps!.canUndo ? 'Nothing to undo' : off, run: () => s.undo(), brief: true },
    { id: 'redo', name: 'Redo', icon: Redo, keys: mac ? '⇧⌘Z' : 'Ctrl Y', off: file && !steps!.canRedo ? 'Nothing to redo' : off, run: () => s.redo(), brief: true },
    { id: 'close', name: file ? `Close ${file.name || 'untitled.txt'}` : 'Close the file', icon: CircleX, words: ['close file', 'remove'], off, run: () => { if (now === 'audio') closeSound(sounds.chosen!); else if (now === 'text') closeText(texts.chosen!); else if (now === 'pdf') closePdf(pdfs.chosen!); else if (now === 'zip') closeZip(zips.chosen!); else closePicture(editor.selected!); }, brief: true },
  ];
  if (now === 'photo' || now === 'video' || now === 'audio') {
    const from = now === 'audio' ? sounds : editor;
    if (count > 1) list.push({ id: 'save all', name: `Save all ${count} ${plural} as a zip`, icon: Save, words: ['download everything', 'export all'], run: () => from.saveAll() });
    if (count > 1 && now !== 'audio') list.push({ id: 'apply all', name: `Use this tool’s changes on all ${count} ${plural}`, icon: Check, words: ['apply to all', 'batch', 'same edits'], off: editor.trying ? undefined : 'Change something in this tool first', run: () => editor.apply(true), undo: true });
  }
  if (now === 'photo') list.push({ id: 'copy', name: 'Copy the image', icon: Copy, keys: `${cmd}C`, words: ['clipboard'], off, run: () => editor.copy() });
  if (now === 'video' || now === 'audio') list.push({ id: 'play', name: 'Play or pause', icon: Play, keys: 'Space', off, run: () => (now === 'video' ? player.toggle() : soundPlayer.toggle(sounds.chosen!)) });
  list.push({ id: 'new text', name: 'Write a new text', icon: Plus, words: ['blank', 'note', 'create'], run: () => { goTo('text'); texts.create(); } });
  for (const tab of Object.keys(tabNames) as Tab[]) if (tab !== now) list.push({ id: `tab ${tab}`, name: `Go to ${tabNames[tab]}`, icon: tabIcons[tab], words: ['tab', 'switch', 'open'], run: () => goTo(tab) });
  for (const [theme, name, icon, words] of [['dark', 'Dark colors', Moon, ['theme', 'dark mode', 'night']], ['light', 'Light colors', Sun, ['theme', 'light mode', 'day']], ['system', 'Colors as on this device', SunMoon, ['theme', 'automatic', 'system']]] as const) list.push({ id: `theme ${theme}`, name, icon, words: [...words, 'appearance'], now: remember.theme === theme ? 'on' : undefined, run: () => remember.setTheme(theme) });
  list.push(
    { id: 'settings', name: 'Open settings', icon: SettingsIcon, words: ['preferences', 'options', 'config'], run: () => { tabs.panel = 'settings'; } },
    { id: 'keys', name: 'Show keyboard shortcuts', icon: Keyboard, keys: '?', words: ['hotkeys', 'help', 'keys'], run: () => { tabs.panel = 'keys'; } },
    { id: 'remember', name: remember.on ? 'Stop remembering my formats and colors' : 'Remember my formats and colors', icon: SettingsIcon, words: ['privacy', 'storage', 'forget', 'settings'], now: remember.on ? 'on' : 'off', run: () => remember.allow(!remember.on) },
    { id: 'reset', name: 'Reset formats and qualities', icon: RotateCcw, words: ['default', 'settings', 'factory'], run: () => { editor.resetSettings(); sounds.resetSettings(); } },
  );
  return list;
}

/** Every tool, those of the open tab first. The same tool of another tab is left out. */
function toolCommands(): Command[] {
  const here = new Set(lists[tabs.now]().map((t) => t.name));
  return (Object.keys(lists) as Tab[]).sort((a, b) => Number(b === tabs.now) - Number(a === tabs.now)).flatMap((tab) => lists[tab]().filter((t) => tab === tabs.now || !here.has(t.name)).map((t): Command => ({
    id: `tool ${tab} ${t.id}`, name: t.name, icon: toolIcons[tab][t.id], words: t.words, note: about[tab][t.id], now: tab === tabs.now ? undefined : tabNames[tab], run: () => goTo(tab, t.id),
  })));
}

/** Open files, to go to by name. */
function fileCommands(): Command[] {
  const row = (tab: Tab, id: string, name: string, size: number, run: () => void): Command => ({ id: `file ${id}`, name, icon: tabIcons[tab], now: tabNames[tab], note: `Open, ${fileSize(size)}`, run: () => { goTo(tab); run(); }, brief: true });
  return [
    ...(['photo', 'video'] as const).flatMap((tab) => editor.files(tab).map((i) => row(tab, i.id, i.name, i.size, () => { editor.selected = i; }))),
    ...sounds.items.map((s) => row('audio', s.id, s.name, s.size, () => { sounds.chosen = s; })),
    ...texts.items.map((t) => row('text', t.id, t.name || 'untitled.txt', t.size, () => { texts.chosen = t; })),
    ...pdfs.items.map((p) => row('pdf', p.id, p.name, p.size, () => { pdfs.chosen = p; })),
    ...zips.items.map((z) => row('zip', z.id, z.name, z.size ?? 0, () => { zips.chosen = z; })),
  ];
}
const recipes = (): Command[] => (tabs.now === 'photo' ? editor.recipes.map((r) => ({ id: `recipe ${r.name}`, name: `Use the recipe ${r.name}`, icon: toolIcons.photo.recipes, words: ['preset', 'saved'], off: editor.selected ? undefined : need.photo, undo: true, run: () => editor.useRecipe(r, false) })) : []);

const most = 9;
/** What fits what was typed, the best first. */
export function find(typed: string, mac: boolean, choose: () => void): Command[] {
  const asked = readRequests(typed).map(act).filter((c) => c !== null), names = new Set(asked.map((c) => c.name));
  const rank = (list: Command[], extra: number) => list.map((c) => ({ c, score: match(typed, { name: c.name, words: c.words ?? [] }) })).filter((r) => r.score > 0 && !names.has(r.c.name)).map((r) => ({ c: r.c, weak: r.score < 5, score: r.score * (r.c.off ? 0.5 : 1) * (r.c.id.startsWith('tool') && r.c.now ? 0.15 : 1) + extra }));
  // A tool of another tab gives way to one that does the same here, even if its name fits better.
  const all = [...rank(toolCommands(), 2), ...rank(actions(mac, choose), 1), ...rank(quick(), 0), ...rank(values(), 0), ...rank(recipes(), 0), ...rank(fileCommands(), 0)];
  // Guesses at a slip only help when nothing fits as it was typed.
  const sure = all.filter((r) => !r.weak);
  return [...asked, ...(sure.length || asked.length ? sure : all).sort((a, b) => b.score - a.score).map((r) => r.c)].slice(0, most);
}

interface Kept { ids: string[] }
const recentIds = () => { const { ids } = remember.read<Kept>('commands'); return Array.isArray(ids) ? ids.filter((i) => typeof i === 'string') : []; };
/** Notes what was used, unless it names a file or holds what someone wrote. */
export function used(c: Command) { if (!c.brief && !/^(recipe|say)/.test(c.id)) remember.write('commands', { ids: [c.id, ...recentIds().filter((i) => i !== c.id)].slice(0, 12) }); }

const usual: Record<Tab, string[]> = {
  photo: ['ask size', 'ask width', 'do to jpeg', 'do square', 'ask text', 'tool photo looks'], video: ['ask size', 'ask trim', 'do to mp4', 'do mute', 'ask speed', 'tool video subtitles'],
  audio: ['do to mp3', 'ask trim', 'do level', 'tool audio silence', 'do smaller'], text: ['do sort', 'do unique', 'tool text find', 'tool text compare', 'do upper'], pdf: ['tool pdf compress', 'tool pdf annotate', 'do turn pages', 'tool pdf password'],
  zip: ['do take all', 'tool zip add', 'tool zip clean', 'do small', 'tool zip password', 'tool zip split'],
};
/** What to show before anything is typed: the last few used here, and some that suit the open file. */
export function start(mac: boolean, choose: () => void): { name: string; list: Command[] }[] {
  const every = [...values(), ...quick(), ...actions(mac, choose), ...toolCommands()], byId = new Map(every.map((c) => [c.id, c]));
  const recent = recentIds().map((id) => byId.get(id)).filter((c) => !!c && !c.off).slice(0, 3) as Command[];
  const open = store().items.length > 0, ideas = (open ? usual[tabs.now] : ['open', ...usual[tabs.now], 'theme dark']).map((id) => byId.get(id)).filter((c) => !!c && !c.off && !recent.includes(c)).slice(0, 6) as Command[];
  const places = every.filter((c) => c.id.startsWith('tab ') && !recent.includes(c));
  return [{ name: 'Recent', list: recent }, { name: 'Suggestions', list: ideas }, { name: 'Go to', list: places.map((c) => ({ ...c, name: c.name.replace(/^Go to /, '') })) }].filter((g) => g.list.length);
}
