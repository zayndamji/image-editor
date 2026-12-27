/** SVT-AV1 built by tools/av1/build.sh, with the functions of tools/av1/encoder.c. */
export interface SvtAv1 {
  HEAPU8: Uint8Array;
  _enc_open(width: number, height: number, rate: number, per: number, preset: number, crf: number, keyInterval: number, tune: number, grain: number, maxKbps: number, primaries: number, transfer: number, matrix: number, fullRange: number): number;
  /** Where the next frame goes, as I420. */
  _enc_buffer(): number;
  _enc_send(pts: number): number;
  _enc_end(): number;
  /** The size of the next packet, 0 when there is none yet, or -1. */
  _enc_next(done: number): number;
  _enc_data(): number;
  _enc_pts(): number;
  _enc_key(): number;
  _enc_last(): number;
}
declare const create: (options: { instantiateWasm: (imports: WebAssembly.Imports, ready: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void) => object }) => Promise<SvtAv1>;
export default create;
