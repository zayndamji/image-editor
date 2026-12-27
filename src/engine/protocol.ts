import type { Area } from '../lib/area';
import type { Pieces } from '../lib/cuts';
import type { Doc, Settings } from '../lib/doc';
import type { Output } from '../lib/files';
import type { JoinOptions } from '../lib/join';

/** Codecs that come as a separate .wasm file. */
export type Codec = 'jpeg' | 'png' | 'webp' | 'avif' | 'jxl' | 'jxlread' | 'heic';
/** Where a bitmap sits in the original, when it is an upscaled part of it. `w` and `h` are the original's size. */
export interface Place { x: number; y: number; scale: number; w: number; h: number }
export interface Still { bitmap: ImageBitmap; delay: number; place?: Place }

/** Formats that browsers can't all open. */
export type Rare = 'heic' | 'tiff' | 'jxl';

// The page decodes images and makes files, so only bitmaps and bytes cross.
export type Request =
  | { type: 'wasm'; codec: Codec; bytes: ArrayBuffer }
  /** More than one frame makes an animation. `loops` is how many times it plays, or 0 for without end. */
  | { type: 'encode'; id: number; frames: Still[]; original: ArrayBuffer | null; canClean: boolean; limit: number | null; to: Output; doc: Doc; settings: Settings; loops?: number;
      /** The opened file, when its details are to be read, and whether nothing but those changes. */
      details?: ArrayBuffer; plain?: boolean }
  | { type: 'preview'; id: number; image: Still | null; doc: Doc; maxSide: number; mark?: Area | null } // null: same image as last time
  | { type: 'import'; id: number; format: Rare; bytes: ArrayBuffer }
  | { type: 'split'; id: number; image: Still; to: Output; doc: Doc; settings: Settings; pieces: Pieces }
  /** PNG icons of each size, on `background` where one is given for that size. */
  | { type: 'icons'; id: number; image: Still; doc: Doc; sizes: { size: number; background?: string }[] }
  | { type: 'join'; id: number; images: { image: Still; doc: Doc }[]; options: JoinOptions };

export interface Made {
  bytes: Uint8Array<ArrayBuffer>; width: number; height: number;
  /** The original was already smaller, so its pixels were kept. */
  kept: boolean;
  /** The quality or number of colours used. */
  value: number;
  fits: boolean;
  /** The quality was lowered to stay below the original's size. */
  lowered: boolean;
  /** The frames of an animation that was written. */
  frames?: number;
  /** Private details were removed. False only when an original was kept in a format we can't clean. */
  clean: boolean;
}
export type EncodeResult = Omit<Made, 'bytes'> & { blob: Blob };
export interface RawPixels { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number; wide: boolean; /** How many pictures the file holds. */ count?: number }
export type Reply =
  | { id: number; ok: true; encoded: Made }
  | { id: number; ok: true; preview: ImageBitmap }
  | { id: number; ok: true; pixels: RawPixels }
  | { id: number; ok: true; files: Uint8Array<ArrayBuffer>[] }
  | { id: number; ok: false; error: string };
