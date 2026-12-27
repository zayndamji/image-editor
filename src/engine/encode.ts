import avifFactory from '@jsquash/avif/codec/enc/avif_enc.js';
import { defaultOptions as avifDefaults } from '@jsquash/avif/meta.js';
import jpegFactory from '@jsquash/jpeg/codec/enc/mozjpeg_enc.js';
import { defaultOptions as jpegDefaults } from '@jsquash/jpeg/meta.js';
import initOxipng, { optimise, optimise_raw } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
import jxlFactory from '@jsquash/jxl/codec/enc/jxl_enc.js';
import { defaultOptions as jxlDefaults } from '@jsquash/jxl/meta.js';
import webpFactory from '@jsquash/webp/codec/enc/webp_enc_simd.js';
import { defaultOptions as webpDefaults } from '@jsquash/webp/meta.js';
import type { Codec } from './protocol';
import type { Settings } from '../lib/doc';
import { encodeBmp, encodeIco } from '../lib/bmp';
import type { Output } from '../lib/files';
import { squarePixels } from '../lib/icon';
import { encodeGif, type GifFrame } from '../lib/gif';
import { encodeApng } from '../lib/apng';
import { webpWriter } from '../lib/webp-anim';
import { encodeIndexedPng } from '../lib/png';
import { encodeTiff } from '../lib/tiff-write';
import { quantize } from '../lib/quantize';
import { resample } from '../lib/resample';
import { largestThatFits } from '../lib/target';

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
/** Below this, damage is easy to see. */
const lowest = 40;
type Encoder = (p: Pixels, value: number, lossless: boolean) => Promise<Uint8Array>;

const wasm = new Map<Codec, ArrayBuffer>();
const ready = new Map<Codec, Promise<any>>();
export const getWasm = (codec: Codec) => wasm.get(codec);
export const addWasm = (format: Codec, bytes: ArrayBuffer) => wasm.set(format, bytes);

function codec(format: Exclude<Codec, 'heic' | 'jxlread'>): Promise<any> {
  let p = ready.get(format);
  if (!p) {
    const bytes = wasm.get(format)!;
    if (format === 'png') p = initOxipng(bytes);
    else {
      const factory = { jpeg: jpegFactory, webp: webpFactory, avif: avifFactory, jxl: jxlFactory }[format as 'jpeg' | 'webp' | 'avif' | 'jxl'] as (o: object) => Promise<any>;
      p = factory({ noInitialRun: true, wasmBinary: bytes });
    }
    ready.set(format, p);
  }
  return p;
}

const run = (module: any, p: Pixels, options: object): Uint8Array => {
  const out = module.encode(new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.length), p.width, p.height, options);
  if (!out) throw new Error(p.width * p.height > 5e7 ? 'This picture is too large for this format in a browser. Choose JPG, or make it smaller with Resize.' : 'The image could not be written in this format.');
  return new Uint8Array(out);
};

export const pngExact = async (p: Pixels): Promise<Uint8Array> => { await codec('png'); return optimise_raw(p.data, p.width, p.height, 2, false, true); };

async function ico(p: Pixels, sizes: number[]): Promise<Uint8Array> {
  const icons = [];
  for (const size of sizes) icons.push({ size, png: await pngExact({ data: squarePixels(p, size), width: size, height: size }) });
  return encodeIco(icons);
}

const encoders: Record<Exclude<Output, 'gif' | 'ico'>, Encoder> = {
  jpeg: async (p, quality) => run(await codec('jpeg'), p, { ...jpegDefaults, quality }),
  webp: async (p, quality, lossless) =>
    run(await codec('webp'), p, { ...webpDefaults, quality, lossless: lossless ? 1 : 0, exact: 0, use_sharp_yuv: 1 }),
  avif: async (p, quality) => run(await codec('avif'), p, { ...avifDefaults, quality, speed: p.width * p.height > 4e6 ? 8 : 6 }),
  // Effort 7 is the library's usual. Very large pictures take a step less, which is much quicker.
  jxl: async (p, quality, lossless) => run(await codec('jxl'), p, { ...jxlDefaults, quality: lossless ? 100 : quality, lossless, effort: p.width * p.height > 4e6 ? 5 : 7 }),
  tiff: async (p) => encodeTiff(p.data, p.width, p.height),
  bmp: async (p) => encodeBmp(p.data, p.width, p.height),
  png: async (p, colors, lossless) => {
    if (lossless) return pngExact(p);
    await codec('png');
    const { palette, indices } = quantize(p.data, p.width, p.height, colors);
    // Level 1 on large images: a quarter faster for about 1% more bytes.
    return optimise(encodeIndexedPng(p.width, p.height, palette, indices), p.width * p.height > 6e6 ? 1 : 2, false, false);
  },
};

export interface Encoded { bytes: Uint8Array; size: number; width: number; height: number; value: number; fits: boolean; lowered?: boolean }

/** `limit` is the original's size, when the result should not be larger than that. */
export async function encode(p: Pixels, format: Output, s: Settings, limitTo: number | null = null): Promise<Encoded> {
  if (format === 'gif') return encodeAnimation([{ data: p.data, delay: 0 }], p.width, p.height, s);
  if (format === 'jpeg' || format === 'bmp') flatten(p.data);
  if (format === 'ico') {
    const bytes = await ico(p, s.icoSizes?.length ? s.icoSizes : [16, 32, 48, 256]);
    return { bytes, size: bytes.length, width: p.width, height: p.height, value: s.quality, fits: true };
  }
  const encoder = encoders[format];
  const lossless = format === 'tiff' || (s.lossless && (format === 'png' || format === 'webp' || format === 'jxl'));
  const at = async (q: Pixels, value: number, exact = false) => {
    const bytes = await encoder(q, value, exact);
    return { bytes, size: bytes.length };
  };
  if (s.mode === 'quality' || format === 'bmp' || format === 'tiff') {
    const value = format === 'png' ? s.colors : s.quality;
    const size = { width: p.width, height: p.height }, first = await at(p, value, lossless);
    const lossy = !lossless && (format === 'jpeg' || format === 'webp' || format === 'avif' || format === 'jxl');
    if (limitTo && lossy && first.size > limitTo && value > lowest) {
      const best = await largestThatFits((v) => at(p, v), limitTo * 0.9, lowest, value - 1);
      if (best.result.size < first.size) return { ...best.result, ...size, value: best.value, fits: true, lowered: true };
    }
    return { ...first, ...size, value, fits: true };
  }
  const limit = s.targetKB * 1000, [min, max] = format === 'png' ? [s.shrink ? 32 : 2, 256] : [s.shrink ? lowest : 5, 95];
  let now = p;
  for (;;) {
    const best = await largestThatFits((v) => at(now, v), limit, min, max, s.shrink);
    if (best.fits || !s.shrink || Math.min(now.width, now.height) < 32) {
      return { ...best.result, width: now.width, height: now.height, value: best.value, fits: best.fits };
    }
    const k = Math.min(0.9, Math.sqrt(limit / best.result.size) * 0.98);
    const width = Math.max(1, Math.round(now.width * k)), height = Math.max(1, Math.round(now.height * k));
    // Always from the full picture, so repeated shrinking doesn't soften it.
    now = { data: resample(p.data, p.width, p.height, width, height), width, height };
  }
}

/**
 * An animation: GIF, APNG (`png`) or WebP. For a file size, GIF and APNG lower the number of colours and
 * WebP the quality. `limit` is the original's size, when a lossy result should not be larger than that.
 */
export async function encodeAnimation(frames: GifFrame[], width: number, height: number, s: Settings, format: Output = 'gif', loops = 0, limitTo: number | null = null): Promise<Encoded> {
  const colored = format !== 'webp';
  const at = async (value: number, exact = false) => {
    let bytes: Uint8Array;
    if (format === 'png') bytes = encodeApng(frames, width, height, { loops, colors: exact ? undefined : value });
    else if (format === 'webp') {
      const module = await codec('webp');
      const writer = webpWriter(width, height, async (data, w, h) => run(module, { data, width: w, height: h }, { ...webpDefaults, quality: value, lossless: exact ? 1 : 0, exact: 0, use_sharp_yuv: 1 }));
      for (const f of frames) await writer.add(f.data, f.delay);
      bytes = writer.finish(loops);
    } else bytes = encodeGif(frames.map((f) => ({ data: f.data.slice(), delay: f.delay })), width, height, { colors: value, loops });
    return { bytes, size: bytes.length };
  };
  if (s.mode === 'quality') {
    const lossless = s.lossless && format !== 'gif', value = colored ? s.colors : s.quality, first = await at(value, lossless);
    if (limitTo && !colored && !lossless && first.size > limitTo && value > lowest) {
      const best = await largestThatFits(at, limitTo * 0.9, lowest, value - 1);
      if (best.result.size < first.size) return { ...best.result, width, height, value: best.value, fits: true, lowered: true };
    }
    return { ...first, width, height, value, fits: true };
  }
  const best = await largestThatFits(at, s.targetKB * 1000, colored ? 2 : 5, colored ? 256 : 95);
  return { ...best.result, width, height, value: best.value, fits: best.fits };
}

function flatten(d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 255) continue;
    const k = a / 255;
    d[i] = d[i] * k + 255 - a; d[i + 1] = d[i + 1] * k + 255 - a; d[i + 2] = d[i + 2] * k + 255 - a; d[i + 3] = 255;
  }
}
