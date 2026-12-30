import type { CollageLook, Piece } from '../lib/collage';
import type { Doc } from '../lib/doc';
import type { Message } from './collage-worker';
import CollageWorker from './collage-worker?worker&inline';
import { drawn, kept, pictureFile } from './picture-file';
import { finished, type Source } from './source';

const failure = 'The collage is too large for the memory this browser allows. Choose a smaller size.';

function talk() {
  const worker = new CollageWorker();
  return {
    send: (m: Message) => new Promise<ImageBitmap | undefined>((done, fail) => {
      worker.onmessage = ({ data }) => (data.error ? fail(new Error(failure)) : done(data.bitmap));
      worker.onerror = (e) => { e.preventDefault(); fail(new Error(failure)); };
      worker.postMessage(m, 'image' in m ? [m.image.bitmap] : []);
    }),
    close: () => worker.terminate(),
  };
}

/** A small copy of one picture as it looks now, for the preview. */
export async function smallPicture(from: Source, doc: Doc, maxSide: number): Promise<ImageBitmap> {
  const image = await finished(from, doc), worker = talk();
  try { return kept((await worker.send({ type: 'small', image, doc, maxSide }))!); } finally { worker.close(); }
}

/** The collage as a PNG, each picture drawn from its full size. */
export async function makeCollage(list: { from: Source; doc: Doc; piece: Piece }[], size: { w: number; h: number }, look: CollageLook): Promise<Blob> {
  const worker = talk();
  try {
    await worker.send({ type: 'start', ...size, look });
    for (const { from, doc, piece } of list) await worker.send({ type: 'add', image: await finished(from, doc), doc, piece });
    return await pictureFile(drawn((await worker.send({ type: 'finish' }))!), failure);
  } finally { worker.close(); }
}
