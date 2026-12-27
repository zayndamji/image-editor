import { drawBackground, drawPiece, type CollageLook, type Piece } from '../lib/collage';
import type { Doc } from '../lib/doc';
import type { Still } from './protocol';
import { render } from './render';

export type Message =
  /** One picture with its edits applied, no larger than `maxSide`. Answers with a bitmap. */
  | { type: 'small'; image: Still; doc: Doc; maxSide: number }
  | { type: 'start'; w: number; h: number; look: CollageLook }
  /** Drawn and let go of at once, so only one full picture is in memory at a time. */
  | { type: 'add'; image: Still; doc: Doc; piece: Piece }
  | { type: 'finish' };

let canvas: OffscreenCanvas, look: CollageLook;
const answer = (bitmap?: ImageBitmap) => self.postMessage({ bitmap }, { transfer: bitmap ? [bitmap] : [] });

self.onmessage = ({ data: m }: MessageEvent<Message>) => {
  try {
    if (m.type === 'start') {
      canvas = new OffscreenCanvas(m.w, m.h);
      look = m.look;
      drawBackground(canvas.getContext('2d')!, m.w, m.h, look);
      return answer();
    }
    if (m.type === 'finish') return answer(canvas.transferToImageBitmap());
    const made = render(m.image, m.doc, m.type === 'small' ? m.maxSide : Infinity).canvas as OffscreenCanvas;
    m.image.bitmap.close();
    if (m.type === 'small') return answer(made.transferToImageBitmap());
    drawPiece(canvas.getContext('2d')!, m.piece, { image: made, width: made.width, height: made.height }, canvas.width, canvas.height, look);
    made.width = made.height = 0;
    answer();
  } catch (e) { self.postMessage({ error: e instanceof Error ? e.message : String(e) }); }
};
