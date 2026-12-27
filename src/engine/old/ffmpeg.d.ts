/** FFmpeg's readers and decoders, built by tools/ffmpeg/build.sh, with the functions of tools/ffmpeg/reader.c. */
export interface Ffmpeg {
  HEAPU8: Uint8Array;
  HEAPF32: Float32Array;
  UTF8ToString(at: number): string;
  _old_open(size: number): number;
  _old_container(): number;
  /** The kind is 0 for the picture and 1 for the sound, here and below. The name is empty when there is none. */
  _old_codec(kind: number): number;
  _old_can_decode(kind: number): number;
  _old_extra(kind: number): number;
  _old_extra_size(kind: number): number;
  _old_begin(): number;
  _old_duration(): number;
  _old_bitrate(): number;
  _old_width(): number;
  _old_height(): number;
  _old_aspect(): number;
  _old_fps(): number;
  _old_turn(): number;
  _old_channels(): number;
  _old_rate(): number;
  /** For each kind, 0 leaves it out, 1 decodes it and 2 copies it. */
  _old_start(picture: number, sound: number, width: number, height: number): number;
  _old_step(): number;
  _old_picture(): number;
  _old_samples(): number;
  _old_sample_count(): number;
  _old_sample_channels(): number;
  _old_sample_rate(): number;
  _old_time(): number;
  _old_dts(): number;
  _old_lasts(): number;
  _old_matrix(): number;
  _old_key(): number;
  _old_data(): number;
  _old_size(): number;
  _old_read_share(): number;
}
declare const create: (options: {
  instantiateWasm: (imports: WebAssembly.Imports, ready: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void) => object;
  oldRead: (to: number, at: number, n: number) => number;
}) => Promise<Ffmpeg>;
export default create;
