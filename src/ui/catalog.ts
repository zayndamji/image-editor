import type { PdfTool } from './pdfs.svelte';
import type { SoundTool } from './sounds.svelte';
import type { Tab } from './tabs.svelte';
import type { TextTool } from './texts.svelte';
import { search, toolsFor } from './tools';

// The tools of the tabs for sound, text and PDF. Those for photos and videos are in tools.ts, with the edits they own.
/** `words` are the things people look for. Search shows the matching one next to the tool. */
interface Entry<T extends string> { id: T; name: string; group: string; words: string[] }

export const soundTools: Entry<SoundTool>[] = [
  { id: 'convert', name: 'Compress and convert', group: 'File', words: ['MP3', 'WAV to MP3', 'M4A to MP3', 'FLAC to MP3', 'Opus', 'Ogg', 'reduce file size', 'bitrate', 'mono', 'quality'] },
  { id: 'details', name: 'Details and tags', group: 'File', words: ['length', 'sample rate', 'channels', 'title', 'artist', 'album', 'cover art', 'ID3', 'metadata', 'info'] },
  { id: 'ringtone', name: 'Ringtone', group: 'File', words: ['m4r', 'iPhone', 'phone ringtone', '30 seconds'] },
  { id: 'record', name: 'Record', group: 'File', words: ['microphone', 'voice recorder', 'voice memo', 'dictaphone', 'mic'] },
  { id: 'cut', name: 'Trim, cut and paste', group: 'Edit', words: ['shorten', 'remove a part', 'silence', 'mute a part', 'crop', 'copy', 'move a part', 'insert silence', 'add a pause'] },
  { id: 'volume', name: 'Volume', group: 'Edit', words: ['louder', 'quieter', 'normalize', 'boost', 'gain', 'loudness'] },
  { id: 'loudness', name: 'Loudness', group: 'Edit', words: ['LUFS', 'normalize', 'level', 'target level', 'podcast', 'streaming', 'Spotify', 'YouTube', 'broadcast', 'true peak', 'same volume', 'limiter'] },
  { id: 'fade', name: 'Fade in and out', group: 'Edit', words: ['fade in', 'fade out'] },
  { id: 'speed', name: 'Speed', group: 'Edit', words: ['slow down', 'speed up', 'faster', 'slower', 'tempo'] },
  { id: 'pitch', name: 'Pitch', group: 'Edit', words: ['higher', 'lower', 'semitones', 'key', 'transpose', 'chipmunk', 'deeper voice'] },
  { id: 'eq', name: 'Equalizer', group: 'Edit', words: ['EQ', 'bass', 'treble', 'mids', 'tone', 'bass boost', 'muffled', 'bright'] },
  { id: 'compress', name: 'Compressor', group: 'Edit', words: ['dynamic range', 'even out volume', 'punch', 'podcast voice'] },
  { id: 'echo', name: 'Echo', group: 'Edit', words: ['reverb', 'delay', 'hall', 'room'] },
  { id: 'join', name: 'Join', group: 'Combine', words: ['merge', 'concatenate', 'put together', 'combine', 'append', 'crossfade'] },
  { id: 'mix', name: 'Mix', group: 'Combine', words: ['overlay', 'music under voice', 'background music', 'layer', 'voiceover', 'two sounds at once'] },
  { id: 'split', name: 'Split into files', group: 'Combine', words: ['cut into pieces', 'chapters', 'equal parts', 'divide', 'tracks', 'at silences'] },
  { id: 'silence', name: 'Remove silence', group: 'Clean up', words: ['pauses', 'dead air', 'gaps', 'trim silence', 'jump cut'] },
  { id: 'noise', name: 'Reduce noise', group: 'Clean up', words: ['hiss', 'hum', 'fan', 'background noise', 'denoise', 'clean'] },
  { id: 'reverse', name: 'Reverse and repeat', group: 'Edit', words: ['backwards', 'loop', 'repeat'] },
];
export const textTools: Entry<TextTool>[] = [
  { id: 'file', name: 'Name and format', group: 'File', words: ['rename', 'save as', 'line endings', 'extension'] },
  { id: 'draft', name: 'Keep a draft', group: 'File', words: ['autosave', 'auto save', 'restore', 'recover', 'unsaved'] },
  { id: 'details', name: 'Details', group: 'File', words: ['word count', 'character count', 'lines', 'reading time'] },
  { id: 'find', name: 'Find and replace', group: 'Edit', words: ['search', 'substitute', 'regular expression', 'regex', 'pattern'] },
  { id: 'case', name: 'Change case', group: 'Edit', words: ['uppercase', 'lowercase', 'capitalize', 'title case', 'sentence case'] },
  { id: 'lines', name: 'Clean up lines', group: 'Edit', words: ['sort', 'remove duplicates', 'remove empty lines', 'trim spaces', 'reverse', 'number lines', 'join lines', 'merge lines', 'add prefix', 'add suffix', 'before and after each line', 'remove accents', 'diacritics'] },
  { id: 'encode', name: 'Encode and hash', group: 'Edit', words: ['Base64', 'decode', 'URL encode', 'percent encoding', 'HTML entities', 'escape', 'unescape', 'SHA-256', 'SHA-1', 'SHA-512', 'checksum'] },
  { id: 'filler', name: 'Placeholder text', group: 'Edit', words: ['lorem ipsum', 'dummy text', 'filler', 'sample text'] },
  { id: 'format', name: 'Check and format', group: 'Check', words: ['JSON', 'XML', 'CSV', 'TSV', 'validate', 'format', 'pretty print', 'beautify', 'minify', 'table', 'spreadsheet', 'separator', 'delimiter'] },
  { id: 'compare', name: 'Compare', group: 'Check', words: ['diff', 'difference', 'changes', 'two files', 'side by side'] },
  { id: 'markdown', name: 'Markdown preview', group: 'Check', words: ['md', 'render', 'export HTML', 'save as HTML', 'Markdown to HTML', 'README'] },
  { id: 'view', name: 'Lines and colors', group: 'View', words: ['line numbers', 'go to line', 'jump to line', 'syntax highlighting', 'colors'] },
];
export const pdfTools: Entry<PdfTool>[] = [
  { id: 'images', name: 'Images to PDF', group: 'Make', words: ['JPG to PDF', 'PNG to PDF', 'photos to PDF', 'scan to PDF', 'A4', 'Letter'] },
  { id: 'pages', name: 'Join, split and arrange', group: 'Pages', words: ['merge PDF', 'combine PDF', 'split PDF', 'reorder pages', 'rotate PDF', 'delete pages', 'extract pages', 'thumbnails'] },
  { id: 'export', name: 'Pages to images', group: 'Pages', words: ['PDF to JPG', 'PDF to PNG', 'screenshot pages', 'convert to picture', 'resolution', 'DPI'] },
  { id: 'compress', name: 'Compress', group: 'Change', words: ['reduce file size', 'make smaller', 'optimize', 'shrink'] },
  { id: 'annotate', name: 'Text, draw and sign', group: 'Change', words: ['add text', 'annotate', 'signature', 'sign PDF', 'draw', 'stamp', 'fill and sign', 'add picture'] },
  { id: 'numbers', name: 'Page numbers', group: 'Change', words: ['number pages', 'pagination', 'footer', 'header'] },
  { id: 'watermark', name: 'Watermark', group: 'Change', words: ['stamp', 'draft', 'confidential'] },
  { id: 'hide', name: 'Redact and remove hidden data', group: 'Change', words: ['redaction', 'black out', 'censor', 'remove metadata', 'remove attachments', 'remove scripts', 'sanitize', 'privacy', 'hide text'] },
  { id: 'forms', name: 'Fill in a form', group: 'Read and fill', words: ['form', 'fields', 'fill PDF', 'checkbox', 'application'] },
  { id: 'copy', name: 'Copy text out', group: 'Read and fill', words: ['extract text', 'PDF to text', 'PDF to TXT', 'copy words'] },
  { id: 'compare', name: 'Compare two PDFs', group: 'Read and fill', words: ['difference', 'diff', 'changes', 'versions', 'contract', 'redline'] },
  { id: 'password', name: 'Password', group: 'File', words: ['unlock PDF', 'remove password', 'protect PDF', 'encrypt', 'lock'] },
];

/** Tools in the other tabs that fit what someone looks for, the best first and at most six. */
export function elsewhere(query: string, now: Tab) {
  if (!query.trim()) return [];
  const lists: [Tab, Entry<string>[]][] = [['photo', toolsFor('photo')], ['video', toolsFor('video')], ['audio', soundTools], ['text', textTools], ['pdf', pdfTools]];
  return lists.filter(([tab]) => tab !== now).flatMap(([tab, tools]) => search(query, tools).slice(0, 3).map((found) => ({ tab, ...found }))).sort((a, b) => Number(!!a.word) - Number(!!b.word)).slice(0, 6);
}
