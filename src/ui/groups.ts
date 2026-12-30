import type { Tab } from './tabs.svelte';

/** Tools listed together in All tools. At most eight, which a test checks. */
export interface Group { id: string; name: string; tools: string[] }

export const groups: Record<Tab, Group[]> = {
  photo: [
    { id: 'export', name: 'Export', tools: ['compress', 'convert', 'meta', 'details', 'recipes'] },
    { id: 'size', name: 'Crop & size', tools: ['crop', 'resize', 'rotate', 'frame', 'upscale', 'perspective', 'distort', 'split'] },
    { id: 'color', name: 'Color', tools: ['adjust', 'looks', 'curves', 'recolor', 'transparency', 'area'] },
    { id: 'retouch', name: 'Retouch', tools: ['retouch', 'effects', 'denoise', 'bokeh', 'motion'] },
    { id: 'add', name: 'Text & draw', tools: ['text', 'draw', 'picture', 'hide'] },
    { id: 'create', name: 'Create', tools: ['collage', 'join', 'slideshow', 'frames', 'code', 'create'] },
    { id: 'files', name: 'Files', tools: ['pages', 'svg'] },
  ],
  video: [
    { id: 'export', name: 'Export', tools: ['compress', 'convert', 'snapshot', 'details', 'recipes'] },
    { id: 'cut', name: 'Cut & time', tools: ['trim', 'parts', 'clips', 'speed', 'fade', 'steady'] },
    { id: 'size', name: 'Crop & size', tools: ['crop', 'resize', 'rotate', 'frame'] },
    { id: 'color', name: 'Color', tools: ['adjust', 'looks', 'curves', 'effects', 'green'] },
    { id: 'add', name: 'Text & draw', tools: ['text', 'subtitles', 'draw', 'picture', 'hide'] },
    { id: 'audio', name: 'Audio', tools: ['sound', 'music'] },
    { id: 'files', name: 'Files', tools: ['record'] },
  ],
  audio: [
    { id: 'export', name: 'Export', tools: ['shrink', 'convert', 'details', 'ringtone'] },
    { id: 'cut', name: 'Cut', tools: ['cut', 'split', 'silence', 'reverse'] },
    { id: 'level', name: 'Level', tools: ['volume', 'loudness', 'fade', 'compress'] },
    { id: 'effects', name: 'Effects', tools: ['eq', 'noise', 'speed', 'pitch', 'echo'] },
    { id: 'combine', name: 'Combine', tools: ['join', 'mix', 'record'] },
  ],
  text: [
    { id: 'edit', name: 'Edit', tools: ['find', 'lines', 'case', 'encode', 'filler'] },
    { id: 'check', name: 'Check & compare', tools: ['format', 'compare', 'details'] },
    { id: 'view', name: 'View', tools: ['markdown', 'view'] },
    { id: 'file', name: 'File', tools: ['file', 'draft'] },
  ],
  pdf: [
    { id: 'pages', name: 'Pages', tools: ['pages', 'images', 'export', 'compress'] },
    { id: 'edit', name: 'Edit', tools: ['annotate', 'forms', 'numbers', 'watermark'] },
    { id: 'protect', name: 'Protect', tools: ['hide', 'password'] },
    { id: 'read', name: 'Read', tools: ['copy', 'compare'] },
  ],
  zip: [
    { id: 'files', name: 'Files', tools: ['extract', 'add', 'arrange', 'clean'] },
    { id: 'whole', name: 'The whole ZIP', tools: ['compress', 'password', 'split', 'join', 'details'] },
  ],
};
/** The tools that are always in sight, the most used first. At most eight. The others are in All tools. */
export const usual: Record<Tab, string[]> = {
  photo: ['compress', 'convert', 'crop', 'resize', 'rotate', 'adjust', 'text', 'hide'],
  video: ['compress', 'convert', 'trim', 'parts', 'crop', 'speed', 'sound', 'text'],
  audio: ['shrink', 'convert', 'cut', 'volume', 'fade', 'noise', 'join', 'record'],
  text: ['find', 'lines', 'case', 'format', 'compare', 'markdown'],
  pdf: ['pages', 'compress', 'annotate', 'forms', 'export', 'images', 'hide'],
  zip: ['extract', 'add', 'arrange', 'clean', 'compress', 'password', 'split'],
};
export const groupOf = (tab: Tab, tool: string) => groups[tab].find((g) => g.tools.includes(tool))!;
