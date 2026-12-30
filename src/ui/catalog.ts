import type { PdfTool } from './pdfs.svelte';
import type { SoundTool } from './sounds.svelte';
import type { TextTool } from './texts.svelte';
import type { ZipTool } from './zips.svelte';

// The tools of the tabs for sound, text, PDF and ZIP. Those for photos and videos are in tools.ts, with the edits they own.
/** `words` are the things people look for. The command bar finds the tool by them. */
interface Entry<T extends string> { id: T; name: string; short?: string; words: string[] }

export const soundTools: Entry<SoundTool>[] = [
  { id: 'shrink', name: 'Compress', words: ['reduce file size', 'smaller', 'bitrate', 'data rate', 'mono', 'quality'] },
  { id: 'convert', name: 'Convert', words: ['change format', 'MP3', 'WAV to MP3', 'M4A to MP3', 'FLAC to MP3', 'Opus', 'Ogg'] },
  { id: 'details', name: 'Details and tags', short: 'Tags', words: ['length', 'sample rate', 'channels', 'title', 'artist', 'album', 'cover art', 'ID3', 'metadata', 'info'] },
  { id: 'ringtone', name: 'Ringtone', words: ['m4r', 'iPhone', 'phone ringtone', '30 seconds'] },
  { id: 'record', name: 'Record', words: ['microphone', 'voice recorder', 'voice memo', 'dictaphone', 'mic'] },
  { id: 'cut', name: 'Trim, cut and paste', short: 'Trim, cut', words: ['shorten', 'remove a part', 'silence', 'mute a part', 'crop', 'copy', 'move a part', 'insert silence', 'add a pause'] },
  { id: 'volume', name: 'Volume', words: ['louder', 'quieter', 'normalize', 'boost', 'gain', 'loudness'] },
  { id: 'loudness', name: 'Loudness', words: ['LUFS', 'normalize', 'level', 'target level', 'podcast', 'streaming', 'Spotify', 'YouTube', 'broadcast', 'true peak', 'same volume', 'limiter'] },
  { id: 'fade', name: 'Fade in and out', short: 'Fade', words: ['fade in', 'fade out'] },
  { id: 'speed', name: 'Speed', words: ['slow down', 'speed up', 'faster', 'slower', 'tempo'] },
  { id: 'pitch', name: 'Pitch', words: ['higher', 'lower', 'semitones', 'key', 'transpose', 'chipmunk', 'deeper voice'] },
  { id: 'eq', name: 'Equalizer', words: ['EQ', 'bass', 'treble', 'mids', 'tone', 'bass boost', 'muffled', 'bright'] },
  { id: 'compress', name: 'Even out volume', short: 'Even out', words: ['compressor', 'dynamic range', 'even out volume', 'punch', 'podcast voice'] },
  { id: 'echo', name: 'Echo', words: ['reverb', 'delay', 'hall', 'room'] },
  { id: 'join', name: 'Join', words: ['merge', 'concatenate', 'put together', 'combine', 'append', 'crossfade'] },
  { id: 'mix', name: 'Mix', words: ['overlay', 'music under voice', 'background music', 'layer', 'voiceover', 'two sounds at once'] },
  { id: 'split', name: 'Split into files', short: 'Split', words: ['cut into pieces', 'chapters', 'equal parts', 'divide', 'tracks', 'at silences'] },
  { id: 'silence', name: 'Remove silence', short: 'Silence', words: ['pauses', 'dead air', 'gaps', 'trim silence', 'jump cut'] },
  { id: 'noise', name: 'Reduce noise', short: 'Noise', words: ['hiss', 'hum', 'fan', 'background noise', 'denoise', 'clean'] },
  { id: 'reverse', name: 'Reverse and repeat', short: 'Reverse', words: ['backwards', 'loop', 'repeat'] },
];
export const textTools: Entry<TextTool>[] = [
  { id: 'file', name: 'Name and format', short: 'Name', words: ['rename', 'save as', 'line endings', 'extension'] },
  { id: 'draft', name: 'Keep a draft', short: 'Draft', words: ['autosave', 'auto save', 'restore', 'recover', 'unsaved'] },
  { id: 'details', name: 'Details', words: ['word count', 'character count', 'lines', 'reading time'] },
  { id: 'find', name: 'Find and replace', short: 'Find', words: ['search', 'substitute', 'regular expression', 'regex', 'pattern'] },
  { id: 'case', name: 'Change case', short: 'Case', words: ['uppercase', 'lowercase', 'capitalize', 'title case', 'sentence case'] },
  { id: 'lines', name: 'Clean up lines', short: 'Clean up', words: ['sort', 'remove duplicates', 'remove empty lines', 'trim spaces', 'reverse', 'number lines', 'join lines', 'merge lines', 'add prefix', 'add suffix', 'before and after each line', 'remove accents', 'diacritics'] },
  { id: 'encode', name: 'Encode and hash', short: 'Encode', words: ['Base64', 'decode', 'URL encode', 'percent encoding', 'HTML entities', 'escape', 'unescape', 'SHA-256', 'SHA-1', 'SHA-512', 'checksum'] },
  { id: 'filler', name: 'Placeholder text', short: 'Filler', words: ['lorem ipsum', 'dummy text', 'filler', 'sample text'] },
  { id: 'format', name: 'Check and format', short: 'Format', words: ['JSON', 'XML', 'CSV', 'TSV', 'validate', 'format', 'pretty print', 'beautify', 'minify', 'table', 'spreadsheet', 'separator', 'delimiter'] },
  { id: 'compare', name: 'Compare', words: ['diff', 'difference', 'changes', 'two files', 'side by side'] },
  { id: 'markdown', name: 'Markdown preview', short: 'Markdown', words: ['md', 'render', 'export HTML', 'save as HTML', 'Markdown to HTML', 'README'] },
  { id: 'view', name: 'Lines and colors', short: 'Lines', words: ['line numbers', 'go to line', 'jump to line', 'syntax highlighting', 'colors'] },
];
export const pdfTools: Entry<PdfTool>[] = [
  { id: 'images', name: 'Images to PDF', short: 'From images', words: ['JPG to PDF', 'PNG to PDF', 'photos to PDF', 'scan to PDF', 'A4', 'Letter'] },
  { id: 'pages', name: 'Join, split and arrange', short: 'Arrange', words: ['merge PDF', 'combine PDF', 'split PDF', 'reorder pages', 'rotate PDF', 'delete pages', 'extract pages', 'thumbnails'] },
  { id: 'export', name: 'Pages to images', short: 'To images', words: ['PDF to JPG', 'PDF to PNG', 'screenshot pages', 'convert to picture', 'resolution', 'DPI'] },
  { id: 'compress', name: 'Compress', words: ['reduce file size', 'make smaller', 'optimize', 'shrink'] },
  { id: 'annotate', name: 'Text, draw and sign', short: 'Text, sign', words: ['add text', 'annotate', 'signature', 'sign PDF', 'draw', 'stamp', 'fill and sign', 'add picture'] },
  { id: 'numbers', name: 'Page numbers', short: 'Numbers', words: ['number pages', 'pagination', 'footer', 'header'] },
  { id: 'watermark', name: 'Watermark', words: ['stamp', 'draft', 'confidential'] },
  { id: 'hide', name: 'Redact and remove hidden data', short: 'Redact', words: ['redaction', 'black out', 'censor', 'remove metadata', 'remove attachments', 'remove scripts', 'sanitize', 'privacy', 'hide text'] },
  { id: 'forms', name: 'Fill in a form', short: 'Fill form', words: ['form', 'fields', 'fill PDF', 'checkbox', 'application'] },
  { id: 'copy', name: 'Copy text out', short: 'Copy text', words: ['extract text', 'PDF to text', 'PDF to TXT', 'copy words'] },
  { id: 'compare', name: 'Compare two PDFs', short: 'Compare', words: ['difference', 'diff', 'changes', 'versions', 'contract', 'redline'] },
  { id: 'password', name: 'Password', words: ['unlock PDF', 'remove password', 'protect PDF', 'encrypt', 'lock'] },
];
export const zipTools: Entry<ZipTool>[] = [
  { id: 'extract', name: 'Take files out', short: 'Take out', words: ['unzip', 'extract', 'unpack', 'open a ZIP', 'decompress', 'CBZ', 'save files from a ZIP'] },
  { id: 'add', name: 'Add files', words: ['make a ZIP', 'create a ZIP', 'zip files', 'pack', 'archive', 'compress a folder', 'folder'] },
  { id: 'arrange', name: 'Rename and move', short: 'Arrange', words: ['rename', 'move', 'new folder', 'delete from a ZIP', 'remove files', 'flatten folders', 'organize'] },
  { id: 'clean', name: 'Clean up', words: ['DS_Store', '__MACOSX', 'Thumbs.db', 'duplicates', 'repeated files', 'empty folders', 'junk'] },
  { id: 'compress', name: 'Compress', words: ['smaller', 'reduce file size', 'largest files', 'compression level', 'store'] },
  { id: 'password', name: 'Password', words: ['lock a ZIP', 'encrypt', 'AES', 'unlock', 'protect', 'remove password'] },
  { id: 'split', name: 'Split into ZIPs', short: 'Split', words: ['email limit', '25 MB', 'parts', 'smaller ZIPs', 'Discord'] },
  { id: 'join', name: 'Join ZIPs', short: 'Join', words: ['merge', 'combine ZIPs', 'put together'] },
  { id: 'details', name: 'Details and check', short: 'Details', words: ['test', 'damaged', 'corrupt', 'info', 'number of files', 'CRC'] },
];
