export type Output = 'jpeg' | 'png' | 'webp' | 'avif';
export type Format = Output | 'gif' | 'bmp' | 'tiff' | 'heic' | 'jxl' | 'ico' | 'svg' | 'other';

export const formatName: Record<Format, string> = {
  jpeg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', gif: 'GIF', bmp: 'BMP', tiff: 'TIFF', heic: 'HEIC',
  jxl: 'JPEG XL', ico: 'ICO', svg: 'SVG', other: 'Unknown',
};
const extension: Record<Output, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif' };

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
  }
  if ((b[0] === 0xff && b[1] === 0x0a) || text(4, 8) === 'JXL ') return 'jxl';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ico';
  if (/<svg[\s>]/i.test(text(0, 1024))) return 'svg';
  return 'other';
}

/** The format used for "same as original": itself when we can write it, otherwise PNG. */
export function sameFormat(f: Format): Output {
  return f === 'jpeg' || f === 'webp' || f === 'avif' ? f : f === 'heic' ? 'jpeg' : 'png';
}

export function outputName(name: string, format: Output): string {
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
