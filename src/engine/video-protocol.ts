import type { Doc, Settings } from '../lib/doc';
import type { Output, VideoFormat } from '../lib/files';
import type { Layer } from '../lib/mix';
import type { Motion } from '../lib/steady';
import type { SlideOptions } from '../lib/slides';
import type { Span } from '../lib/audio/silence';
import type { VideoInfo } from '../lib/video';

// Pictures cross as bitmaps, and the page makes the files.
/** What opening says about a file with sound and no picture, which goes to the sound editor instead. */
export const onlySound = 'It has no picture, only sound.';
/** What opening says about picture or sound in a format that has to be converted first. */
export const oldCodec = 'It uses an older format that has to be converted first.';
export interface VideoOpened { w: number; h: number; info: VideoInfo; poster: ImageBitmap }
export interface VideoMade {
  width: number; height: number; to: Output | VideoFormat;
  /** Bits per second of the result, or 0 when the picture was copied. */
  value: number;
  /** Which of the tries is the result. */
  attempt: number;
  fits: boolean; kept: boolean; lowered: boolean; soundLost: boolean;
}
/** One clip of a joined video. The first file is the job's own, and so on in order. */
export interface JoinPart { doc: Doc; info: VideoInfo }
export interface SlideMusic { file: Blob; seconds: number; layer: Layer }
export interface Shaking { times: number[]; motions: (Motion | null)[] }
export type Turn = 'none' | 'cross' | 'black';
export type VideoJob =
  | { type: 'open'; kind: VideoFormat }
  /** How long a sound file is, or an error when it can't be used. */
  | { type: 'sound'; file: Blob }
  | { type: 'thumbs'; count: number; height: number }
  | { type: 'frame'; time: number; doc: Doc; info: VideoInfo }
  /** How the camera shook, frame by frame. */
  | { type: 'shake' }
  /** The stretches of its sound that stay under `threshold` dB for at least `pause` seconds. */
  | { type: 'quiet'; file: Blob; threshold: number; pause: number }
  /** The times at which a new scene begins. */
  | { type: 'scenes'; sensitivity: number }
  /** A video made of pictures. */
  | { type: 'slides'; pictures: Blob[]; options: SlideOptions; music: SlideMusic | null }
  /** Several frames with the edits, `width` wide, each sent as a `thumb`. */
  | { type: 'frames'; times: number[]; width: number; doc: Doc; info: VideoInfo }
  /** Without `settings`, the video is saved close to the original, copying whatever wasn't edited. */
  | { type: 'convert'; doc: Doc; info: VideoInfo; settings: Settings | null; /** Our own AV1 encoder, for that format. */ av1?: WebAssembly.Module; /** The encoder, for an animated WebP. */ webp?: ArrayBuffer }
  /** `turn` is how one clip becomes the next, over so many `seconds`: at once, blended together, or through black. */
  | { type: 'join'; parts: JoinPart[]; turn: Turn; seconds: number };
export type ToVideoWorker = { job: VideoJob; sizes: number[] } | { answer: number; bytes: ArrayBuffer };
export type FromVideoWorker =
  | { type: 'read'; id: number; file: number; start: number; end: number }
  | { type: 'progress'; share: number }
  | { type: 'chunk'; attempt: number; position: number; bytes: Uint8Array<ArrayBuffer> }
  | { type: 'thumb'; index: number; bitmap: ImageBitmap }
  | { type: 'done'; result: VideoOpened | VideoMade | ImageBitmap | Shaking | Span[] | number[] | number | null }
  | { type: 'error'; message: string };
