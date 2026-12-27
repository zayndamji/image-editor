export type Output = 'jpeg' | 'png' | 'webp' | 'avif' | 'jxl' | 'tiff' | 'gif' | 'bmp' | 'ico';
export type VideoFormat = 'mp4' | 'mov' | 'webm' | 'mkv';
export type AudioFormat = 'mp3' | 'm4a' | 'aac' | 'ogg' | 'flac' | 'wav';
/** Older videos, which are converted once before they are edited. */
export type OldFormat = 'avi' | 'asf' | 'flv' | 'mpg' | 'ts';
export type Format = Output | VideoFormat | AudioFormat | OldFormat | 'heic' | 'svg' | 'pdf' | 'raw' | 'psd' | 'other';

export const formatName: Record<Format, string> = {
  jpeg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', gif: 'GIF', bmp: 'BMP', tiff: 'TIFF', heic: 'HEIC',
  jxl: 'JPEG XL', ico: 'ICO', svg: 'SVG', pdf: 'PDF', raw: 'RAW', psd: 'PSD', mp4: 'MP4', mov: 'MOV', webm: 'WebM', mkv: 'MKV', other: 'Unknown',
  avi: 'AVI', asf: 'WMV', flv: 'FLV', mpg: 'MPEG', ts: 'TS',
  mp3: 'MP3', m4a: 'M4A', aac: 'AAC', ogg: 'Ogg', flac: 'FLAC', wav: 'WAV',
};
const extension: Record<Output | VideoFormat | AudioFormat, string> = { mp3: 'mp3', m4a: 'm4a', aac: 'aac', ogg: 'ogg', flac: 'flac', wav: 'wav', jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif', jxl: 'jxl', tiff: 'tif', gif: 'gif', bmp: 'bmp', ico: 'ico', mp4: 'mp4', mov: 'mov', webm: 'webm', mkv: 'mkv' };
export const isVideo = (f: Format): f is VideoFormat => f === 'mp4' || f === 'mov' || f === 'webm' || f === 'mkv';
export const isSound = (f: Format): f is AudioFormat => f === 'mp3' || f === 'm4a' || f === 'aac' || f === 'ogg' || f === 'flac' || f === 'wav';
export const isOld = (f: Format): f is OldFormat => f === 'avi' || f === 'asf' || f === 'flv' || f === 'mpg' || f === 'ts';
export const mimeType = (f: Output) => (f === 'ico' ? 'image/x-icon' : `image/${f}`);

export function detectFormat(b: Uint8Array): Format {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (text(1, 4) === 'PNG') return 'png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'AVI ') return 'avi';
  if (text(0, 4) === '0&\xb2u' && b[4] === 0x8e && b[5] === 0x66) return 'asf';
  if (text(0, 3) === 'FLV' && b[3] === 1) return 'flv';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && (b[3] === 0xba || b[3] === 0xb3)) return 'mpg';
  // Transport streams mark every block. Cameras add four bytes before each one.
  if ([0, 4].some((from) => [0, 1, 2, 3].every((i) => b[from + i * (188 + from)] === 0x47))) return 'ts';
  if (text(0, 4) === 'fLaC') return 'flac';
  if (text(0, 4) === 'OggS') return 'ogg';
  if (text(0, 5) === '%PDF-') return 'pdf';
  if (text(0, 4) === '8BPS') return 'psd';
  if (text(0, 3) === 'ID3') return 'mp3';
  // MP3 and AAC start each block with the same 11 bits. The next ones tell them apart.
  if (b[0] === 0xff && (b[1] & 0xe6) === 0xe2) return 'mp3';
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'aac';
  if (text(0, 3) === 'GIF') return 'gif';
  if (text(0, 2) === 'BM') return 'bmp';
  // Canon's CR2 is a TIFF marked "CR". Other RAW files that are TIFFs are only known by their names.
  if (text(0, 4) === 'II*\0' && text(8, 10) === 'CR') return 'raw';
  if (text(0, 4) === 'II*\0' || text(0, 4) === 'MM\0*') return 'tiff';
  if (text(4, 8) === 'ftyp') {
    const brand = text(8, 12);
    if (brand === 'crx ') return 'raw';
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (/^(hei|hev|mif1|msf1)/.test(brand)) return 'heic';
    if (/^M4[AB] /.test(brand)) return 'm4a';
    return brand === 'qt  ' ? 'mov' : 'mp4';
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return text(0, 64).includes('webm') ? 'webm' : 'mkv';
  if ((b[0] === 0xff && b[1] === 0x0a) || text(4, 8) === 'JXL ') return 'jxl';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ico';
  if (/<svg[\s>]/i.test(text(0, 1024))) return 'svg';
  return 'other';
}

/** The format used for "same as original": itself when we can write it, otherwise PNG. */
export function sameFormat(f: Format): Output {
  return f === 'jpeg' || f === 'webp' || f === 'avif' || f === 'jxl' || f === 'tiff' || f === 'gif' ? f : f === 'heic' || f === 'raw' ? 'jpeg' : 'png';
}

export function outputName(name: string, format: Output | VideoFormat | AudioFormat): string {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name;
  const next = `${base}.${extension[format]}`;
  return next.toLowerCase() === name.toLowerCase() || (format === 'jpeg' && /\.jpeg$/i.test(name))
    ? `${base}-edited.${extension[format]}` : next;
}

export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf('.');
    let next = name;
    for (let n = 2; used.has(next.toLowerCase()); n++) next = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
    used.add(next.toLowerCase());
    return next;
  });
}

export function fileSize(n: number): string {
  if (n < 1000) return `${n} B`;
  const [v, unit] = n < 999_500 ? [n / 1e3, 'KB'] : [n / 1e6, 'MB'];
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${unit}`;
}

export function savedText(before: number, after: number): string {
  const p = Math.round((after / before - 1) * 100);
  return p === 0 ? 'Same size' : p < 0 ? `${-p}% smaller` : `${p}% larger`;
}

/** The image in a data URI or in plain Base64, or null when the text is something else. */
export function imageFromText(text: string): Uint8Array<ArrayBuffer> | null {
  const uri = /^\s*data:image\/[^,]*?(;base64)?,([\s\S]*)$/i.exec(text), body = uri ? uri[2] : text;
  try {
    const bytes = uri && !uri[1] ? new TextEncoder().encode(decodeURIComponent(body))
      : Uint8Array.from(atob(body.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    return detectFormat(bytes) === 'other' ? null : bytes;
  } catch { return null; }
}
