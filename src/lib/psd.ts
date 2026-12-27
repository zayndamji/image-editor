import { getCompositeImageData, getLayerImageData, initializeCanvas, readPsd, type Layer, type PixelData } from 'ag-psd';
import { MOST_PIXELS, type Pictures } from './tiff';

export interface Psd extends Pictures { w: number; h: number; flattened(): ReturnType<Pictures['pixels']> }

// Only plain pixel arrays are wanted, so no canvas is needed, in a worker or anywhere.
initializeCanvas(() => { throw new Error('no canvas'); }, (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as ImageData);

const damaged = () => new Error('This PSD file is damaged, cut off or of a kind that is not supported.');
const large = () => new Error('This PSD file is too large to open here.');

/** To 8 bits a channel, which is what pictures on the web have. */
function rgba(p: PixelData | undefined): ReturnType<Pictures['pixels']> {
  if (!p || p.data.length !== p.width * p.height * 4) throw damaged();
  const data = p.data instanceof Uint16Array ? Uint8ClampedArray.from(p.data, (v) => v >> 8) : new Uint8ClampedArray(p.data as Uint8ClampedArray);
  return { data, width: p.width, height: p.height };
}
function decode<T>(run: () => T): T {
  try { return run(); } catch { throw damaged(); }
}

/** The library reads past the end without complaint and gives black, so the lengths are checked first. */
function checkWhole(v: DataView) {
  const big = v.getUint16(4) === 2, channels = v.getUint16(12), h = v.getUint32(14), w = v.getUint32(18), depth = v.getUint16(22);
  let at = 26;
  // Color table, settings and layers, each after its length.
  for (const wide of [false, false, big]) {
    const bytes = wide ? 8 : 4;
    if (at + bytes > v.byteLength) throw damaged();
    at += bytes + (wide ? v.getUint32(at) * 2 ** 32 + v.getUint32(at + 4) : v.getUint32(at));
  }
  if (at + 2 > v.byteLength) throw damaged();
  const packing = v.getUint16(at);
  at += 2;
  let need = 0;
  if (packing === 0) need = channels * h * Math.ceil((w * depth) / 8);
  else if (packing === 1) { // packed rows, after a table of their lengths
    const each = big ? 4 : 2, rows = channels * h;
    if (at + rows * each > v.byteLength) throw damaged();
    need = rows * each;
    for (let i = 0; i < rows; i++) need += big ? v.getUint32(at + i * 4) : v.getUint16(at + i * 2);
  }
  if (at + need > v.byteLength) throw damaged();
}

/** Reads the structure only. Each picture is decoded when asked for, so one at a time is in memory. */
export function openPsd(bytes: ArrayBuffer): Psd {
  const v = new DataView(bytes);
  if (v.byteLength < 26 || v.getUint32(0) !== 0x38425053) throw damaged();
  if (!(v.getUint32(14) * v.getUint32(18) <= MOST_PIXELS)) throw large();
  if (v.getUint16(22) > 16) throw new Error('PSD files with 32 bits a channel are not supported.');
  checkWhole(v);
  const psd = decode(() => readPsd(bytes, { useRawData: true, useRawThumbnail: true, skipLinkedFilesData: true, totalMemoryLimit: 1.5e9 }));
  const layers: { layer: Layer; name: string; hidden: boolean }[] = [];
  const walk = (list: Layer[] | undefined, path: string, hidden: boolean, depth: number) => {
    for (const layer of list ?? []) {
      if (layers.length >= 1000 || depth > 20) return;
      const name = path + (layer.name || `Layer ${layers.length + 1}`), off = hidden || !!layer.hidden;
      if (layer.children) walk(layer.children, `${name} / `, off, depth + 1);
      else if ((layer.right ?? 0) > (layer.left ?? 0) && (layer.bottom ?? 0) > (layer.top ?? 0)) layers.push({ layer, name, hidden: off });
    }
  };
  walk(psd.children, '', false, 0);
  const size = (l: Layer) => ({ w: l.right! - l.left!, h: l.bottom! - l.top! });
  const check = (w: number, h: number) => { if (!(w * h <= MOST_PIXELS)) throw large(); };
  return {
    w: psd.width, h: psd.height,
    parts: layers.map(({ layer, name, hidden }) => ({ name, ...size(layer), hidden })),
    flattened() { return rgba(decode(() => getCompositeImageData(psd))); },
    pixels(index) {
      const { layer } = layers[index], { w, h } = size(layer);
      check(w, h);
      return rgba(decode(() => getLayerImageData(layer)));
    },
  };
}
