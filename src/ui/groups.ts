import type { Tab } from './tabs.svelte';

/** Tools shown together under one icon. At most eight fit without scrolling, which a test checks. */
export interface Group { id: string; name: string; tools: string[] }

export const groups: Record<Tab, Group[]> = {
  photo: [
    { id: 'export', name: 'Export', tools: ['compress', 'meta', 'details', 'recipes'] },
    { id: 'size', name: 'Crop & size', tools: ['crop', 'resize', 'rotate', 'frame', 'upscale', 'perspective', 'distort', 'split'] },
    { id: 'color', name: 'Color', tools: ['adjust', 'looks', 'curves', 'recolor', 'transparency', 'area'] },
    { id: 'retouch', name: 'Retouch', tools: ['retouch', 'effects', 'denoise', 'bokeh', 'motion'] },
    { id: 'add', name: 'Text & draw', tools: ['text', 'draw', 'picture', 'hide'] },
    { id: 'create', name: 'Create', tools: ['collage', 'join', 'slideshow', 'frames', 'code', 'create'] },
    { id: 'files', name: 'Files', tools: ['pages', 'svg', 'zip'] },
  ],
  video: [
    { id: 'export', name: 'Export', tools: ['compress', 'snapshot', 'details', 'recipes'] },
    { id: 'cut', name: 'Cut & time', tools: ['trim', 'parts', 'clips', 'speed', 'fade', 'steady'] },
    { id: 'size', name: 'Crop & size', tools: ['crop', 'resize', 'rotate', 'frame'] },
    { id: 'color', name: 'Color', tools: ['adjust', 'looks', 'curves', 'effects', 'green'] },
    { id: 'add', name: 'Text & draw', tools: ['text', 'subtitles', 'draw', 'picture', 'hide'] },
    { id: 'audio', name: 'Audio', tools: ['sound', 'music'] },
    { id: 'files', name: 'Files', tools: ['record', 'zip'] },
  ],
  audio: [
    { id: 'export', name: 'Export', tools: ['convert', 'details', 'ringtone'] },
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
};
export const groupOf = (tab: Tab, tool: string) => groups[tab].find((g) => g.tools.includes(tool))!;
