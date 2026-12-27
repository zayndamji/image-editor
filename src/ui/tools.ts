import { defaultDoc, type Doc } from '../lib/doc';

export type ToolId = 'compress' | 'crop' | 'rotate' | 'resize' | 'upscale' | 'frame' | 'adjust' | 'curves' | 'looks' | 'effects' | 'transparency' | 'hide' | 'draw' | 'text' | 'details' | 'create' | 'join' | 'split' | 'picture' | 'frames' | 'trim' | 'parts' | 'subtitles' | 'steady' | 'slideshow' | 'fade' | 'record' | 'music' | 'sound' | 'snapshot' | 'speed' | 'clips';
export interface Tool { id: ToolId; name: string; group: string; words: string[]; for?: 'video' | 'both' }

/** `words` are the things people look for. Search shows the matching one next to the tool. */
export const tools: Tool[] = [
  { id: 'compress', name: 'Compress and convert', for: 'both', group: 'File', words: ['MP4', 'video to GIF', 'MOV to MP4', 'MP4 to WebM', 'WebM to MP4', 'target size in MB', 'optimize', 'reduce file size', 'quality', 'target size in KB', 'PNG to JPG', 'JPG to PNG', 'WebP to JPG', 'WebP to PNG', 'JPG to WebP', 'PNG to WebP', 'AVIF to JPG', 'AVIF to PNG', 'JPG to AVIF', 'PNG to AVIF', 'SVG to PNG', 'BMP to PNG', 'GIF to PNG', 'PNG to GIF', 'JPG to GIF', 'WebP to GIF', 'HEIC to JPG', 'TIFF to JPG', 'PNG to BMP', 'JPG to BMP', 'PNG to ICO', 'favicon', 'icon', 'remove metadata', 'remove EXIF', 'remove location', 'number of colors'] },
  { id: 'details', name: 'Details', for: 'both', group: 'File', words: ['dimensions', 'file size', 'color palette', 'top colors', 'Base64', 'data URI', 'file type', 'aspect ratio', 'info'] },
  { id: 'frames', name: 'Animation', group: 'File', words: ['GIF frames', 'GIF speed', 'reverse GIF', 'extract frames', 'slow down', 'speed up'] },
  { id: 'slideshow', name: 'Slideshow', group: 'File', words: ['photos to video', 'images to video', 'video from pictures', 'photo video', 'JPG to MP4', 'music'] },
  { id: 'create', name: 'New image', group: 'File', words: ['blank image', 'empty image', 'gradient', 'solid color', 'Base64 to image', 'data URI to image', 'decode Base64'] },
  { id: 'record', name: 'Record', for: 'video', group: 'File', words: ['record screen', 'screen recorder', 'webcam', 'camera', 'screencast', 'capture'] },
  { id: 'trim', name: 'Trim', for: 'video', group: 'Video', words: ['cut', 'shorten', 'start', 'end', 'length', 'clip'] },
  { id: 'parts', name: 'Cut and split', for: 'video', group: 'Video', words: ['remove the middle', 'cut out a part', 'delete a section', 'split into parts', 'separate files', 'keep parts', 'divide', 'segments', 'scissors'] },
  { id: 'sound', name: 'Sound', for: 'video', group: 'Video', words: ['mute', 'remove audio', 'silent', 'volume', 'louder', 'quieter', 'extract audio', 'MP4 to MP3', 'video to MP3'] },
  { id: 'steady', name: 'Steady the picture', for: 'video', group: 'Video', words: ['stabilize', 'stabilizer', 'shaky video', 'camera shake', 'smooth', 'anti-shake'] },
  { id: 'fade', name: 'Fade in and out', for: 'video', group: 'Video', words: ['fade to black', 'fade from black', 'dissolve', 'intro', 'outro'] },
  { id: 'music', name: 'Music and voice', for: 'video', group: 'Video', words: ['add music', 'add audio to video', 'background music', 'voiceover', 'narration', 'soundtrack', 'replace the sound', 'song'] },
  { id: 'speed', name: 'Speed and direction', for: 'video', group: 'Video', words: ['reverse', 'backwards', 'boomerang', 'loop', 'repeat', 'freeze frame', 'pause on a frame', 'slow motion', 'slow down', 'speed up', 'time lapse', 'faster'] },
  { id: 'clips', name: 'Join clips', for: 'video', group: 'Video', words: ['merge', 'combine', 'concatenate', 'stitch', 'add videos together', 'crossfade', 'transition', 'dissolve'] },
  { id: 'subtitles', name: 'Subtitles', for: 'video', group: 'Video', words: ['captions', 'SRT', 'VTT', 'burn in subtitles', 'hard subtitles', 'transcript', 'closed captions', 'add text over time'] },
  { id: 'snapshot', name: 'Save frames', for: 'video', group: 'Video', words: ['screenshot', 'still', 'thumbnail', 'video to JPG', 'video to PNG', 'extract frames', 'save a frame', 'contact sheet', 'storyboard', 'image sequence', 'thumbnails'] },
  { id: 'crop', name: 'Crop', for: 'both', group: 'Shape', words: ['cut', 'trim', 'aspect ratio', 'square', 'Instagram', 'story'] },
  { id: 'rotate', name: 'Rotate and flip', for: 'both', group: 'Shape', words: ['turn', 'mirror', 'straighten', 'tilt', 'horizontal', 'vertical', 'orientation'] },
  { id: 'resize', name: 'Resize', for: 'both', group: 'Shape', words: ['scale', 'downscale', 'enlarge', 'width', 'height', 'percent', 'thumbnail', 'exact size', 'stretch', 'canvas size', 'fit', 'fill', 'blurred background', 'vertical video', 'letterbox', 'black bars', 'Instagram', 'TikTok', 'story'] },
  { id: 'upscale', name: 'AI upscaler', group: 'Shape', words: ['upscale', 'enlarge', 'enhance', 'super resolution', 'increase resolution', 'make bigger', 'unblur', '2x', '4x'] },
  { id: 'frame', name: 'Border and corners', for: 'both', group: 'Shape', words: ['round corners', 'padding', 'margin', 'stroke', 'space around', 'frame', 'polaroid'] },
  { id: 'split', name: 'Split into pieces', group: 'Shape', words: ['slice', 'tiles', 'cut into strips', 'Instagram grid', 'carousel'] },
  { id: 'join', name: 'Join images', group: 'Shape', words: ['collage', 'merge', 'combine', 'side by side', 'stitch', 'sprite sheet', 'make a GIF', 'images to GIF', 'duplicate'] },
  { id: 'adjust', name: 'Adjust color', for: 'both', group: 'Color', words: ['brightness', 'contrast', 'saturation', 'hue', 'warmth', 'temperature', 'lightness', 'highlights', 'shadows', 'exposure'] },
  { id: 'curves', name: 'Curves', for: 'both', group: 'Color', words: ['tone curve', 'levels', 'RGB', 'black point', 'white point', 'color balance'] },
  { id: 'looks', name: 'Looks', for: 'both', group: 'Color', words: ['grayscale', 'black and white', 'sepia', 'invert', 'negative', 'dither', 'posterize', 'threshold', 'filter', 'retro'] },
  { id: 'transparency', name: 'Transparency', group: 'Color', words: ['remove background', 'remove white background', 'green screen', 'chroma key', 'remove color', 'add background', 'opacity', 'semitransparent'] },
  { id: 'effects', name: 'Blur and sharpen', for: 'both', group: 'Detail', words: ['blur', 'sharpen', 'pixelate', 'mosaic', 'noise', 'grain', 'vignette'] },
  { id: 'hide', name: 'Hide an area', for: 'both', group: 'Detail', words: ['censor', 'redact', 'blur a face', 'pixelate a face', 'license plate', 'black box', 'cover'] },
  { id: 'draw', name: 'Draw and annotate', for: 'both', group: 'Detail', words: ['arrow', 'pen', 'highlighter', 'marker', 'line', 'rectangle', 'box', 'square', 'circle', 'oval', 'shapes', 'paint', 'doodle', 'underline', 'freehand'] },
  { id: 'text', name: 'Text', for: 'both', group: 'Detail', words: ['watermark', 'meme', 'caption', 'annotate', 'label', 'copyright'] },
  { id: 'picture', name: 'Picture on top', for: 'both', group: 'Detail', words: ['logo', 'image watermark', 'sticker', 'overlay', 'stamp', 'signature'] },
];

export const toolsFor = (kind: 'photo' | 'video') => tools.filter((t) => t.for === 'both' || (kind === 'video' ? t.for === 'video' : !t.for));

/** The part of the edits each tool owns, for "in use" marks, reset and copying to other images. */
export const parts: Partial<Record<ToolId, (d: Doc) => Partial<Doc>>> = {
  crop: (d) => ({ shape: { ...d.shape, turns: 0, flipH: false, flipV: false, angle: 0 } }),
  rotate: (d) => ({ shape: { ...d.shape, crop: null } }),
  resize: (d) => ({ resize: d.resize }),
  upscale: (d) => ({ upscale: d.upscale }),
  frame: (d) => ({ frame: d.frame }),
  adjust: (d) => ({ adjust: d.adjust }),
  curves: (d) => ({ curves: d.curves }),
  looks: (d) => ({ effects: { ...defaultDoc.effects, look: d.effects.look } }),
  effects: (d) => ({ effects: { ...d.effects, look: 'none', level: 50 } }),
  transparency: (d) => ({ transparency: d.transparency }),
  hide: (d) => ({ hide: d.hide }),
  draw: (d) => ({ marks: d.marks }),
  text: (d) => ({ text: d.text }),
  picture: (d) => ({ stamps: d.stamps }),
  frames: (d) => ({ animation: d.animation }),
  trim: (d) => ({ clip: { ...defaultDoc.clip, start: d.clip.start, end: d.clip.end, fast: d.clip.fast } }),
  steady: (d) => ({ steady: d.steady }),
  music: (d) => ({ music: d.music }),
  subtitles: (d) => ({ subtitles: d.subtitles }),
  parts: (d) => ({ clip: { ...defaultDoc.clip, parts: d.clip.parts } }),
  sound: (d) => ({ clip: { ...defaultDoc.clip, mute: d.clip.mute, volume: d.clip.volume } }),
  speed: (d) => ({ clip: { ...defaultDoc.clip, speed: d.clip.speed, direction: d.clip.direction, times: d.clip.times, holds: d.clip.holds } }),
  fade: (d) => ({ clip: { ...defaultDoc.clip, fadeIn: d.clip.fadeIn, fadeOut: d.clip.fadeOut } }),
};
export function inUse(id: ToolId, d: Doc) {
  const part = parts[id];
  return !!part && JSON.stringify(part(d)) !== JSON.stringify(part(defaultDoc));
}
export function resetTool(id: ToolId, d: Doc): Doc {
  const e = d.effects, z = defaultDoc.effects;
  switch (id) {
    case 'crop': return { ...d, shape: { ...d.shape, crop: null } };
    case 'rotate': return { ...d, shape: defaultDoc.shape };
    case 'looks': return { ...d, effects: { ...e, look: z.look, level: z.level } };
    case 'effects': return { ...d, effects: { ...z, look: e.look, level: e.level } };
    case 'trim': return { ...d, clip: { ...d.clip, start: 0, end: null, fast: false } };
    case 'parts': return { ...d, clip: { ...d.clip, parts: [] } };
    case 'sound': return { ...d, clip: { ...d.clip, mute: false, volume: 0 } };
    case 'speed': return { ...d, clip: { ...d.clip, speed: 100, direction: 'forwards', times: 1, holds: [] } };
    case 'fade': return { ...d, clip: { ...d.clip, fadeIn: 0, fadeOut: 0 } };
    default: return { ...d, ...(parts[id]?.(defaultDoc) ?? {}) };
  }
}

/** Finds tools by name first, then by what people call the job. */
export function search(query: string): { tool: Tool; word: string }[];
export function search<T extends { name: string; words: string[] }>(query: string, among: T[]): { tool: T; word: string }[];
export function search(query: string, among: { name: string; words: string[] }[] = tools) {
  const q = query.trim().toLowerCase();
  if (!q) return among.map((tool) => ({ tool, word: '' }));
  return among.flatMap((tool) => {
    if (tool.name.toLowerCase().includes(q)) return [{ tool, word: '', rank: 0 }];
    const word = tool.words.find((w) => w.toLowerCase().startsWith(q)) ?? tool.words.find((w) => w.toLowerCase().includes(q));
    return word ? [{ tool, word, rank: 1 }] : [];
  }).sort((a, b) => a.rank - b.rank);
}
