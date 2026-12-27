import webpFactory from '@jsquash/webp/codec/enc/webp_enc_simd.js';
import { defaultOptions } from '@jsquash/webp/meta.js';
import type { StillEncoder } from '../lib/webp-anim';

/** The WebP encoder for workers that make many frames. The page passes the encoder's bytes in. */
export async function webpEncoder(wasm: ArrayBuffer, quality: number): Promise<StillEncoder> {
  const module = await webpFactory({ noInitialRun: true, wasmBinary: wasm });
  return async (data, width, height) => {
    const out = module.encode(new Uint8Array(data.buffer, data.byteOffset, data.length), width, height, { ...(defaultOptions as object), quality, use_sharp_yuv: 1 });
    if (!out) throw new Error('A frame could not be written as WebP.');
    return new Uint8Array(out);
  };
}
