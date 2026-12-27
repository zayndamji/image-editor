import './pako-global';
import UTIF from 'utif2';

/** The pictures inside one file, decoded only when asked for. */
export interface Pictures {
  parts: { name: string; w: number; h: number; hidden: boolean }[];
  pixels(index: number): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };
}
export const MOST_PIXELS = 1e8;
const damaged = () => new Error('This TIFF file is damaged or cut off.');

/** The chain of pages must end. A loop in it would keep the decoder busy for ever. */
export function checkTiff(bytes: ArrayBuffer) {
  const v = new DataView(bytes), order = v.byteLength >= 8 ? v.getUint16(0) : 0, le = order === 0x4949;
  if (!le && order !== 0x4d4d) throw damaged();
  const seen = new Set<number>();
  for (let at = v.getUint32(4, le); at;) {
    if (seen.has(at) || seen.size >= 2000 || at + 2 > v.byteLength) throw damaged();
    seen.add(at);
    const next = at + 2 + v.getUint16(at, le) * 12;
    if (next + 4 > v.byteLength) break;
    at = v.getUint32(next, le);
  }
}

export function openTiff(bytes: ArrayBuffer): Pictures {
  checkTiff(bytes);
  let pages: UTIF.IFD[];
  // Reduced copies of a page, such as camera previews, are not pages of their own.
  try { pages = UTIF.decode(bytes).filter((p) => p.t256 && p.t257 && !(Number((p.t254 as number[] | undefined)?.[0] ?? 0) & 1)); } catch { throw damaged(); }
  if (!pages.length) throw new Error('No image was found in this TIFF.');
  const size = (p: UTIF.IFD) => ({ w: Number((p.t256 as number[])[0]), h: Number((p.t257 as number[])[0]) });
  return {
    parts: pages.map((p, i) => ({ name: `Page ${i + 1}`, ...size(p), hidden: false })),
    pixels(index) {
      const page = pages[index], { w, h } = size(page);
      if (!(w * h <= MOST_PIXELS)) throw new Error('This TIFF page is too large to open.');
      let data: Uint8ClampedArray<ArrayBuffer>;
      try {
        UTIF.decodeImage(bytes, page);
        data = new Uint8ClampedArray(UTIF.toRGBA8(page));
      } catch { throw damaged(); }
      if (data.length !== page.width * page.height * 4 || !data.length) throw new Error('This kind of TIFF is not supported.');
      // The decoded samples are kept on the page. Let go of them.
      delete (page as { data?: unknown }).data;
      return { data, width: page.width, height: page.height };
    },
  };
}
