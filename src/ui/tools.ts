import { defaultDoc, type Doc, type Effects } from '../lib/doc';
import { withoutPerspective } from '../lib/warp';

export type ToolId = 'area' | 'retouch' | 'perspective' | 'distort' | 'motion' | 'bokeh' | 'denoise' | 'compress' | 'crop' | 'rotate' | 'resize' | 'upscale' | 'frame' | 'adjust' | 'curves' | 'looks' | 'effects' | 'transparency' | 'hide' | 'draw' | 'text' | 'details' | 'create' | 'join' | 'split' | 'picture' | 'frames' | 'trim' | 'parts' | 'subtitles' | 'green' | 'steady' | 'slideshow' | 'fade' | 'record' | 'music' | 'sound' | 'snapshot' | 'speed' | 'clips' | 'recolor' | 'code' | 'collage' | 'zip' | 'meta' | 'pages' | 'svg' | 'recipes';
export interface Tool { id: ToolId; name: string; group: string; words: string[]; for?: 'video' | 'both' }

/** `words` are the things people look for. Search shows the matching one next to the tool. */
export const tools: Tool[] = [
  { id: 'compress', name: 'Compress and convert', for: 'both', group: 'File', words: ['MP4', 'video to GIF', 'video to animated WebP', 'MOV to MP4', 'MP4 to WebM', 'WebM to MP4', 'AVI to MP4', 'WMV to MP4', 'FLV to MP4', 'MPG MPEG VOB to MP4', '3GP DivX Xvid old video', 'target size in MB', 'optimize', 'reduce file size', 'quality', 'target size in KB', 'PNG to JPG', 'JPG to PNG', 'WebP to JPG', 'WebP to PNG', 'JPG to WebP', 'PNG to WebP', 'AVIF to JPG', 'AVIF to PNG', 'JPG to AVIF', 'PNG to AVIF', 'SVG to PNG', 'BMP to PNG', 'GIF to PNG', 'PNG to GIF', 'JPG to GIF', 'WebP to GIF', 'HEIC to JPG', 'TIFF to JPG', 'PNG to TIFF', 'JPG to TIFF', 'TIF', 'JPEG XL', 'JXL to JPG', 'JXL to PNG', 'JPG to JXL', 'PNG to JXL', 'PNG to BMP', 'JPG to BMP', 'PNG to ICO', 'favicon', 'icon', 'web manifest', 'apple touch icon', 'remove metadata', 'remove EXIF', 'remove location', 'number of colors'] },
  { id: 'details', name: 'Details', for: 'both', group: 'File', words: ['dimensions', 'file size', 'color palette', 'top colors', 'Base64', 'data URI', 'file type', 'aspect ratio', 'info'] },
  { id: 'meta', name: 'Metadata', group: 'File', words: ['EXIF', 'camera', 'date taken', 'GPS', 'location', 'author', 'copyright', 'DPI', 'PPI', 'print resolution', 'privacy', 'edit date', 'keep EXIF', 'photo information', 'software'] },
  { id: 'pages', name: 'Pages and layers', group: 'File', words: ['TIFF pages', 'multi-page TIFF', 'HEIC burst', 'several pictures', 'PSD layers', 'Photoshop', 'PSD to PNG', 'TIFF to PNG'] },
  { id: 'svg', name: 'Edit SVG', group: 'File', words: ['SVG editor', 'recolor SVG', 'resize SVG', 'clean SVG', 'minify SVG', 'optimize SVG', 'vector', 'remove scripts', 'icon color'] },
  { id: 'zip', name: 'ZIP files', for: 'both', group: 'File', words: ['unzip', 'open a ZIP', 'extract from ZIP', 'archive', 'compressed folder', 'CBZ'] },
  { id: 'recipes', name: 'Recipes and file names', for: 'both', group: 'File', words: ['preset', 'saved settings', 'batch', 'repeat the same edits', 'apply to many files', 'rename', 'file name pattern', 'numbering', 'name before saving', 'date in the name', 'size in the name'] },
  { id: 'trim', name: 'Trim', for: 'video', group: 'Video', words: ['cut', 'shorten', 'start', 'end', 'length', 'clip'] },
  { id: 'parts', name: 'Cut and split', for: 'video', group: 'Video', words: ['remove the middle', 'cut out a part', 'delete a section', 'split into parts', 'separate files', 'keep parts', 'divide', 'segments', 'scissors', 'cut silence', 'remove silent parts', 'jump cuts', 'scene detection', 'split at scenes'] },
  { id: 'speed', name: 'Speed and direction', for: 'video', group: 'Video', words: ['reverse', 'backwards', 'boomerang', 'loop', 'repeat', 'freeze frame', 'pause on a frame', 'slow motion', 'slow down', 'speed up', 'time lapse', 'faster'] },
  { id: 'fade', name: 'Fade in and out', for: 'video', group: 'Video', words: ['fade to black', 'fade from black', 'dissolve', 'intro', 'outro'] },
  { id: 'steady', name: 'Steady the picture', for: 'video', group: 'Video', words: ['stabilize', 'stabilizer', 'shaky video', 'camera shake', 'smooth', 'anti-shake'] },
  { id: 'clips', name: 'Join clips', for: 'video', group: 'Video', words: ['merge', 'combine', 'concatenate', 'stitch', 'add videos together', 'crossfade', 'transition', 'dissolve'] },
  { id: 'subtitles', name: 'Subtitles', for: 'video', group: 'Video', words: ['captions', 'SRT', 'VTT', 'burn in subtitles', 'hard subtitles', 'transcript', 'closed captions', 'add text over time'] },
  { id: 'music', name: 'Music and voice', for: 'video', group: 'Video', words: ['add music', 'add audio to video', 'background music', 'voiceover', 'narration', 'soundtrack', 'replace the sound', 'song'] },
  { id: 'sound', name: 'Sound', for: 'video', group: 'Video', words: ['mute', 'remove audio', 'silent', 'volume', 'louder', 'quieter', 'extract audio', 'MP4 to MP3', 'video to MP3'] },
  { id: 'snapshot', name: 'Save frames', for: 'video', group: 'Video', words: ['screenshot', 'still', 'thumbnail', 'video to JPG', 'video to PNG', 'extract frames', 'save a frame', 'contact sheet', 'storyboard', 'image sequence', 'thumbnails'] },
  { id: 'crop', name: 'Crop', for: 'both', group: 'Shape', words: ['cut', 'trim', 'aspect ratio', 'square', 'Instagram', 'story', 'circle', 'round', 'avatar', 'trim empty edges', 'remove borders', 'auto crop'] },
  { id: 'rotate', name: 'Rotate and flip', for: 'both', group: 'Shape', words: ['turn', 'mirror', 'straighten', 'tilt', 'horizontal', 'vertical', 'orientation'] },
  { id: 'perspective', name: 'Straighten perspective', group: 'Shape', words: ['perspective correction', 'keystone', 'four corners', 'scan a document', 'deskew', 'fix a slanted photo', 'building lines'] },
  { id: 'distort', name: 'Skew, swirl and wave', group: 'Shape', words: ['distort', 'warp', 'shear', 'twirl', 'ripple', 'fisheye', 'lens distortion', 'barrel distortion', 'wide angle', 'bulge', 'pinch'] },
  { id: 'resize', name: 'Resize', for: 'both', group: 'Shape', words: ['scale', 'downscale', 'enlarge', 'width', 'height', 'percent', 'thumbnail', 'exact size', 'stretch', 'canvas size', 'fit', 'fill', 'blurred background', 'vertical video', 'letterbox', 'black bars', 'Instagram', 'TikTok', 'story', 'megapixels', 'pixel art', 'nearest neighbor'] },
  { id: 'upscale', name: 'AI upscaler', group: 'Shape', words: ['upscale', 'enlarge', 'enhance', 'super resolution', 'increase resolution', 'make bigger', 'unblur', '2x', '4x'] },
  { id: 'frame', name: 'Border and corners', for: 'both', group: 'Shape', words: ['round corners', 'padding', 'margin', 'stroke', 'space around', 'frame', 'polaroid', 'drop shadow', 'one side', 'film'] },
  { id: 'split', name: 'Split into pieces', group: 'Shape', words: ['slice', 'tiles', 'cut into strips', 'Instagram grid', 'carousel', 'pixel size', 'custom cuts'] },
  { id: 'join', name: 'Join images', group: 'Shape', words: ['collage', 'merge', 'combine', 'side by side', 'stitch', 'sprite sheet', 'make a GIF', 'images to GIF', 'duplicate'] },
  { id: 'collage', name: 'Collage', group: 'Shape', words: ['free collage', 'photo collage', 'mood board', 'scrapbook', 'layout', 'combine photos', 'arrange pictures', 'picture grid'] },
  { id: 'area', name: 'Select an area', group: 'Color and detail', words: ['selection', 'mask', 'lasso', 'marquee', 'magic wand', 'similar color', 'feather', 'soft edge', 'invert selection', 'part of the image', 'edit one area', 'local adjustment'] },
  { id: 'adjust', name: 'Adjust color', for: 'both', group: 'Color and detail', words: ['brightness', 'contrast', 'saturation', 'hue', 'warmth', 'temperature', 'lightness', 'highlights', 'shadows', 'exposure', 'vibrance', 'tint', 'whites', 'blacks', 'auto fix', 'automatic', 'histogram', 'enhance'] },
  { id: 'curves', name: 'Curves', for: 'both', group: 'Color and detail', words: ['tone curve', 'levels', 'RGB', 'black point', 'white point', 'color balance'] },
  { id: 'looks', name: 'Looks', for: 'both', group: 'Color and detail', words: ['grayscale', 'black and white', 'sepia', 'invert', 'negative', 'dither', 'posterize', 'threshold', 'filter', 'retro', 'presets', 'vintage', 'duotone', 'halftone', 'solarize', 'glitch', 'emboss', 'edges', 'outline drawing'] },
  { id: 'effects', name: 'Blur and sharpen', for: 'both', group: 'Color and detail', words: ['blur', 'sharpen', 'pixelate', 'mosaic', 'noise', 'grain', 'vignette', 'glow', 'bloom'] },
  { id: 'motion', name: 'Motion and zoom blur', group: 'Color and detail', words: ['motion blur', 'speed blur', 'directional blur', 'radial blur', 'spin blur', 'zoom blur', 'panning'] },
  { id: 'bokeh', name: 'Background blur', group: 'Color and detail', words: ['blur background', 'bokeh', 'portrait mode', 'depth of field', 'blur around', 'keep sharp', 'focus'] },
  { id: 'denoise', name: 'Reduce noise', group: 'Color and detail', words: ['noise reduction', 'denoise', 'remove grain', 'grainy photo', 'despeckle', 'clean up', 'smooth', 'high ISO'] },
  { id: 'retouch', name: 'Clone, heal and erase', group: 'Color and detail', words: ['retouch', 'clone stamp', 'healing brush', 'remove a spot', 'blemish', 'remove an object', 'dodge', 'burn', 'lighten a part', 'darken a part', 'eraser', 'rubber', 'brush'] },
  { id: 'recolor', name: 'Replace a color', group: 'Color and detail', words: ['change color', 'swap color', 'recolor', 'color replacement'] },
  { id: 'green', name: 'Green screen', for: 'video', group: 'Color and detail', words: ['chroma key', 'blue screen', 'remove background', 'replace background', 'remove a color', 'virtual background', 'keying'] },
  { id: 'transparency', name: 'Transparency', group: 'Color and detail', words: ['remove background', 'remove white background', 'green screen', 'chroma key', 'remove color', 'add background', 'opacity', 'semitransparent', 'gradient background', 'picture background', 'soft edges', 'feather'] },
  { id: 'text', name: 'Text', for: 'both', group: 'Add and cover', words: ['watermark', 'meme', 'caption', 'annotate', 'label', 'copyright', 'font', 'italic', 'outline', 'shadow', 'curved text', 'background box', 'letter spacing', 'speech bubble', 'emoji', 'stickers'] },
  { id: 'picture', name: 'Picture on top', for: 'both', group: 'Add and cover', words: ['logo', 'image watermark', 'sticker', 'overlay', 'stamp', 'signature'] },
  { id: 'draw', name: 'Draw and annotate', for: 'both', group: 'Add and cover', words: ['arrow', 'pen', 'highlighter', 'marker', 'line', 'rectangle', 'box', 'square', 'circle', 'oval', 'shapes', 'paint', 'doodle', 'underline', 'freehand', 'numbered steps', 'step markers'] },
  { id: 'hide', name: 'Hide an area', for: 'both', group: 'Add and cover', words: ['censor', 'redact', 'blur a face', 'pixelate a face', 'license plate', 'black box', 'cover', 'oval', 'round', 'freehand', 'lasso'] },
  { id: 'frames', name: 'Animation', group: 'Make', words: ['GIF frames', 'GIF speed', 'reverse GIF', 'extract frames', 'slow down', 'speed up', 'delete frames', 'reorder frames', 'add frames', 'frame time', 'delay', 'loop count', 'duplicate frames', 'animated WebP', 'APNG', 'animated PNG', 'make a GIF'] },
  { id: 'slideshow', name: 'Slideshow', group: 'Make', words: ['photos to video', 'images to video', 'video from pictures', 'photo video', 'JPG to MP4', 'music'] },
  { id: 'record', name: 'Record', for: 'video', group: 'Make', words: ['record screen', 'screen recorder', 'webcam', 'camera', 'screencast', 'capture'] },
  { id: 'code', name: 'QR code and barcode', group: 'Make', words: ['QR code maker', 'QR generator', 'QR reader', 'scan a code', 'barcode', 'Code 128', 'EAN-13', 'Wi-Fi code', 'vCard', 'contact code', 'link to QR'] },
  { id: 'create', name: 'New image', group: 'Make', words: ['blank image', 'empty image', 'gradient', 'solid color', 'Base64 to image', 'data URI to image', 'decode Base64'] },
];

export const toolsFor = (kind: 'photo' | 'video') => tools.filter((t) => t.for === 'both' || (kind === 'video' ? t.for === 'video' : !t.for));

/** What the Looks tool sets. The rest of the effects belong to Blur and sharpen. */
const looks = ({ look, level, preset, strength, dark, light }: Effects) => ({ look, level, preset, strength, dark, light });

/** The part of the edits each tool owns, for "in use" marks, reset and copying to other images. */
export const parts: Partial<Record<ToolId, (d: Doc) => Partial<Doc>>> = {
  crop: (d) => ({ shape: { ...d.shape, turns: 0, flipH: false, flipV: false, angle: 0 } }),
  rotate: (d) => ({ shape: { ...d.shape, crop: null } }),
  resize: (d) => ({ resize: d.resize }),
  upscale: (d) => ({ upscale: d.upscale }),
  frame: (d) => ({ frame: d.frame }),
  area: (d) => ({ area: d.area }),
  retouch: (d) => ({ retouch: d.retouch }),
  perspective: (d) => ({ perspective: d.perspective }),
  distort: (d) => ({ distort: d.distort }),
  motion: (d) => ({ smear: d.smear }),
  bokeh: (d) => ({ bokeh: d.bokeh }),
  denoise: (d) => ({ denoise: d.denoise }),
  adjust: (d) => ({ adjust: d.adjust }),
  curves: (d) => ({ curves: d.curves }),
  looks: (d) => ({ effects: { ...defaultDoc.effects, ...looks(d.effects) } }),
  effects: (d) => ({ effects: { ...d.effects, ...looks(defaultDoc.effects) } }),
  transparency: (d) => ({ transparency: d.transparency }),
  green: (d) => ({ transparency: d.transparency }),
  recolor: (d) => ({ recolor: d.recolor }),
  hide: (d) => ({ hide: d.hide }),
  draw: (d) => ({ marks: d.marks }),
  text: (d) => ({ text: d.text }),
  picture: (d) => ({ stamps: d.stamps }),
  frames: (d) => ({ animation: d.animation }),
  meta: (d) => ({ meta: d.meta }),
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
  switch (id) {
    case 'crop': return { ...d, shape: { ...d.shape, crop: null, circle: false } };
    case 'perspective': return { ...d, ...withoutPerspective(d) };
    case 'rotate': return { ...d, shape: defaultDoc.shape };
    case 'looks': return { ...d, effects: { ...d.effects, ...looks(defaultDoc.effects) } };
    case 'effects': return { ...d, effects: { ...defaultDoc.effects, ...looks(d.effects) } };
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
