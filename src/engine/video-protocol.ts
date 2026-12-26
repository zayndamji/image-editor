import type { Doc, Settings } from '../lib/doc';
import type { Output, VideoFormat } from '../lib/files';
import type { VideoInfo } from '../lib/video';

// Pictures cross as bitmaps, and the page makes the files.
/** What opening says about a file with sound and no picture, which goes to the sound editor instead. */
export const onlySound = 'It has no picture, only sound.';
export interface VideoOpened { w: number; h: number; info: VideoInfo; poster: ImageBitmap }
export interface VideoMade {
  width: number; height: number; to: Output | VideoFormat;
  /** Bits per second that were asked for, or 0 when the picture was copied. */
  value: number;
  /** Which of the tries is the result. */
  attempt: number;
  fits: boolean; kept: boolean; lowered: boolean; soundLost: boolean;
}
export type VideoJob =
  | { type: 'open'; kind: VideoFormat }
  | { type: 'thumbs'; count: number; height: number }
  | { type: 'frame'; time: number; doc: Doc; info: VideoInfo }
  /** Without `settings`, the video is saved close to the original, copying whatever wasn't edited. */
  | { type: 'convert'; doc: Doc; info: VideoInfo; settings: Settings | null };
export type ToVideoWorker = { job: VideoJob; size: number } | { answer: number; bytes: ArrayBuffer };
export type FromVideoWorker =
  | { type: 'read'; id: number; start: number; end: number }
  | { type: 'progress'; share: number }
  | { type: 'chunk'; attempt: number; position: number; bytes: Uint8Array<ArrayBuffer> }
  | { type: 'thumb'; index: number; bitmap: ImageBitmap }
  | { type: 'done'; result: VideoOpened | VideoMade | ImageBitmap | null }
  | { type: 'error'; message: string };
