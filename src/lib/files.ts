export type Output = 'jpeg' | 'png' | 'webp' | 'avif' | 'gif' | 'bmp' | 'ico';
export type VideoFormat = 'mp4' | 'mov' | 'webm' | 'mkv';
export type Format = Output | VideoFormat | 'tiff' | 'heic' | 'jxl' | 'svg' | 'other';

export const formatName: Record<Format, string> = {
  jpeg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', gif: 'GIF', bmp: 'BMP', tiff: 'TIFF', heic: 'HEIC',
  jxl: 'JPEG XL', ico: 'ICO', svg: 'SVG', mp4: 'MP4', mov: 'MOV', webm: 'WebM', mkv: 'MKV', other: 'Unknown',
};
const extension: Record<Output | VideoFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif', gif: 'gif', bmp: 'bmp', ico: 'ico', mp4: 'mp4', mov: 'mov', webm: 'webm', mkv: 'mkv' };
export const isVideo = (f: Format): f is VideoFormat => f === 'mp4' || f === 'mov' || f === 'webm' || f === 'mkv';
export const mimeType = (f: Output) => (f === 'ico' ? 'image/x-icon' : `image/${f}`);

export function detectFormat(b: Uint8Array): Format {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (text(1, 4) === 'PNG') return 'png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(0, 3) === 'GIF') return 'gif';
  if (text(0, 2) === 'BM') return 'bmp';
  if (text(0, 4) === 'II*\0' || text(0, 4) === 'MM\0*') return 'tiff';
  if (text(4, 8) === 'ftyp') {
    const brand = text(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (/^(hei|hev|mif1|msf1)/.test(brand)) return 'heic';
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
  return f === 'jpeg' || f === 'webp' || f === 'avif' || f === 'gif' ? f : f === 'heic' ? 'jpeg' : 'png';
}

export function outputName(name: string, format: Output | VideoFormat): string {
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
