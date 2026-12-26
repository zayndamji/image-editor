import type { Doc, Settings } from '../lib/doc';
import type { Format, Output } from '../lib/files';

// The page decodes images and makes files. In Safari, a worker in a page opened by double-click can't read
// any Blob, so only bitmaps and bytes cross.
export type Request =
  | { type: 'wasm'; format: Output; bytes: ArrayBuffer }
  | { type: 'encode'; id: number; bitmap: ImageBitmap; original: ArrayBuffer | null; from: Format; to: Output; doc: Doc; settings: Settings }
  | { type: 'preview'; id: number; bitmap: ImageBitmap | null; doc: Doc; maxSide: number } // null: same image as last time;

export interface Made {
  bytes: Uint8Array<ArrayBuffer>; width: number; height: number;
  /** The original was already smaller, so its pixels were kept. */
  kept: boolean;
  /** The quality or number of colours used. */
  value: number;
  fits: boolean;
  /** Private details were removed. False only when an original was kept in a format we can't clean. */
  clean: boolean;
}
export type EncodeResult = Omit<Made, 'bytes'> & { blob: Blob };
export type Reply =
  | { id: number; ok: true; encoded: Made }
  | { id: number; ok: true; preview: ImageBitmap }
  | { id: number; ok: false; error: string };
