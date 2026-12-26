import avifFactory from '@jsquash/avif/codec/enc/avif_enc.js';
import { defaultOptions as avifDefaults } from '@jsquash/avif/meta.js';
import jpegFactory from '@jsquash/jpeg/codec/enc/mozjpeg_enc.js';
import { defaultOptions as jpegDefaults } from '@jsquash/jpeg/meta.js';
import initOxipng, { optimise, optimise_raw } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
import webpFactory from '@jsquash/webp/codec/enc/webp_enc_simd.js';
import { defaultOptions as webpDefaults } from '@jsquash/webp/meta.js';
import type { Settings } from '../lib/doc';
import type { Output } from '../lib/files';
import { encodeIndexedPng } from '../lib/png';
import { quantize } from '../lib/quantize';
import { resample } from '../lib/resample';
import { largestThatFits } from '../lib/target';

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
type Encoder = (p: Pixels, value: number, lossless: boolean) => Promise<Uint8Array>;

const wasm = new Map<Output, ArrayBuffer>();
const ready = new Map<Output, Promise<any>>();
export const addWasm = (format: Output, bytes: ArrayBuffer) => wasm.set(format, bytes);

function codec(format: Output): Promise<any> {
  let p = ready.get(format);
  if (!p) {
    const bytes = wasm.get(format)!;
    if (format === 'png') p = initOxipng(bytes);
    else {
      const factory = { jpeg: jpegFactory, webp: webpFactory, avif: avifFactory }[format] as (o: object) => Promise<any>;
      p = factory({ noInitialRun: true, wasmBinary: bytes });
    }
    ready.set(format, p);
  }
  return p;
}

const run = (module: any, p: Pixels, options: object): Uint8Array => {
  const out = module.encode(new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.length), p.width, p.height, options);
  if (!out) throw new Error('The image could not be written in this format.');
  return new Uint8Array(out);
};

const encoders: Record<Output, Encoder> = {
  jpeg: async (p, quality) => run(await codec('jpeg'), p, { ...jpegDefaults, quality }),
  webp: async (p, quality, lossless) =>
    run(await codec('webp'), p, { ...webpDefaults, quality, lossless: lossless ? 1 : 0, exact: 0, use_sharp_yuv: 1 }),
  avif: async (p, q) => {
    // AVIF looks as good as a JPG at a lower number, so the slider means about the same for both.
    const quality = Math.round(q <= 75 ? (q * 50) / 75 : 50 + (q - 75) * 2);
    return run(await codec('avif'), p, { ...avifDefaults, quality, speed: p.width * p.height > 4e6 ? 8 : 6 });
  },
  png: async (p, colors, lossless) => {
    await codec('png');
    if (lossless) return optimise_raw(p.data, p.width, p.height, 2, false, true);
    const { palette, indices } = quantize(p.data, p.width, p.height, colors);
    // Level 1 on large images: a quarter faster for about 1% more bytes.
    return optimise(encodeIndexedPng(p.width, p.height, palette, indices), p.width * p.height > 6e6 ? 1 : 2, false, false);
  },
};

export interface Encoded { bytes: Uint8Array; size: number; width: number; height: number; value: number; fits: boolean }

export async function encode(p: Pixels, format: Output, s: Settings): Promise<Encoded> {
  if (format === 'jpeg') flatten(p.data);
  const encoder = encoders[format];
  const lossless = s.lossless && (format === 'png' || format === 'webp');
  const at = async (q: Pixels, value: number, exact = false) => {
    const bytes = await encoder(q, value, exact);
    return { bytes, size: bytes.length };
  };
  if (s.mode === 'quality') {
    const value = format === 'png' ? s.colors : s.quality;
    return { ...(await at(p, value, lossless)), width: p.width, height: p.height, value, fits: true };
  }
  const limit = s.targetKB * 1000, [min, max] = format === 'png' ? [s.shrink ? 32 : 2, 256] : [s.shrink ? 40 : 5, 95];
  let now = p;
  for (;;) {
    const best = await largestThatFits((v) => at(now, v), limit, min, max);
    if (best.fits || !s.shrink || Math.min(now.width, now.height) < 32) {
      return { ...best.result, width: now.width, height: now.height, value: best.value, fits: best.fits };
    }
    const k = Math.min(0.9, Math.sqrt(limit / best.result.size) * 0.98);
    const width = Math.max(1, Math.round(now.width * k)), height = Math.max(1, Math.round(now.height * k));
    // Always from the full picture, so repeated shrinking doesn't soften it.
    now = { data: resample(p.data, p.width, p.height, width, height), width, height };
  }
}

function flatten(d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 255) continue;
    const k = a / 255;
    d[i] = d[i] * k + 255 - a; d[i + 1] = d[i + 1] * k + 255 - a; d[i + 2] = d[i + 2] * k + 255 - a; d[i + 3] = 255;
  }
}
