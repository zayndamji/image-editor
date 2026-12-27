/** Everything here needs only the browser: it can be moved to another project with this folder. */

/** Numbers from the AV1 specification: 1 is BT.709 for all three, 2 is "not said". */
export interface Av1Color { primaries: number; transfer: number; matrix: number; fullRange: boolean }
export interface Av1Config {
  width: number; height: number; fps: number;
  /** 4 and up, slower and smaller the lower it is. */
  preset: number;
  /** Constant quality from 1 to 63, lower is better. */
  crf: number;
  color: Av1Color;
}
/** One frame as it comes out, in the order it is shown. Times are whatever units the frames were given in. */
export interface Av1Packet { data: Uint8Array; key: boolean; timestamp: number; duration: number }

export type ToEncoder =
  | { type: 'start'; wasm: WebAssembly.Module; config: Av1Config }
  | { type: 'frame'; data: ArrayBuffer }
  | { type: 'end' };
export type FromEncoder =
  | { type: 'took' }
  | { type: 'packet'; data: ArrayBuffer; index: number; key: boolean }
  | { type: 'done' }
  | { type: 'error'; message: string };
