/** How a video is shared out between encoders: each takes a piece of a few seconds that starts with a key frame. */

/** About what one encoder holds for a picture of this size, measured at presets 6 to 8. */
export const encoderBytes = (width: number, height: number) => 150e6 + 150 * width * height;
export const frameBytes = (width: number, height: number) => width * height + 2 * Math.ceil(width / 2) * Math.ceil(height / 2);

/** One core is left for reading the video and for the page. Large pictures get fewer, because of memory. */
export function workerCount(cores: number, width: number, height: number, memory = 1.5e9) {
  return Math.max(1, Math.min(8, cores - 1, Math.floor(memory / encoderBytes(width, height))));
}

/**
 * Frames in each piece. Four seconds, because every piece costs a key frame. A short video is cut into one piece for
 * each worker, but none under two seconds. `frames` is how many are expected, when that is known.
 */
export function pieceFrames(fps: number, workers: number, frames = Infinity) {
  const usual = Math.max(1, Math.round(fps * 4)), least = Math.max(1, Math.round(fps * 2));
  if (workers === 1) return usual;
  return Math.min(usual, Math.max(least, Math.ceil(frames / workers)));
}

/** Frames that may wait to be encoded, so that the queue stays under `memory` bytes but no worker goes without. */
export const queueFrames = (width: number, height: number, workers: number, memory = 4e8) =>
  Math.max(workers * 2 + 2, Math.floor(memory / frameBytes(width, height)));

/**
 * Keeps packets in the order of the video. Pieces are encoded at the same time, so a later piece's packets wait
 * until every earlier piece is finished.
 */
export function ordered<T>(out: (item: T) => void) {
  const pieces: { waiting: T[]; done: boolean }[] = [];
  let first = 0;
  const at = (piece: number) => (pieces[piece - first] ??= { waiting: [], done: false });
  return {
    add(piece: number, item: T) {
      if (piece === first) out(item); else at(piece).waiting.push(item);
    },
    done(piece: number) {
      at(piece).done = true;
      while (pieces[0]?.done) {
        pieces.shift();
        first++;
        // The next piece is now the first, so what it has made so far can go out.
        for (const item of pieces[0]?.waiting.splice(0) ?? []) out(item);
      }
    },
  };
}
