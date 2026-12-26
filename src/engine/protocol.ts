import type { Doc, Settings } from '../lib/doc';
import type { Format, Output } from '../lib/files';

export type Request =
  | { type: 'wasm'; format: Output; bytes: ArrayBuffer }
  | { type: 'encode'; id: number; source: Blob; from: Format; to: Output; doc: Doc; settings: Settings }
  | { type: 'preview'; id: number; source: Blob; doc: Doc; maxSide: number };

export interface EncodeResult {
  blob: Blob; width: number; height: number;
  /** The original was already smaller, so its pixels were kept. */
  kept: boolean;
  /** The quality or number of colours used. */
  value: number;
  fits: boolean;
  /** Private details were removed. False only when an original was kept in a format we can't clean. */
  clean: boolean;
}
export type Reply =
  | { id: number; ok: true; encoded: EncodeResult }
  | { id: number; ok: true; preview: ImageBitmap }
  | { id: number; ok: false; error: string };
