import { canStrip, stripMetadata } from '../lib/metadata';
import { addWasm, encode } from './encode';
import type { Made, Reply, Request } from './protocol';
import { render } from './render';

const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
let held: ImageBitmap | null = null;

async function runEncode(r: Extract<Request, { type: 'encode' }>): Promise<Made> {
  const ctx = render(r.bitmap, r.doc);
  r.bitmap.close();
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const out = await encode({ data: image.data, width, height }, r.to, r.settings);
  if (r.original) {
    const original = stripMetadata(new Uint8Array(r.original), r.from);
    const good = r.settings.mode === 'quality' || original.length <= r.settings.targetKB * 1000;
    if (good && (original.length <= out.size || r.settings.mode === 'size')) {
      return { bytes: original as Uint8Array<ArrayBuffer>, width, height, kept: true, value: out.value, fits: true, clean: canStrip(r.from) };
    }
  }
  return { bytes: out.bytes as Uint8Array<ArrayBuffer>, width: out.width, height: out.height, kept: false, value: out.value, fits: out.fits, clean: true };
}

self.onmessage = async ({ data: r }: MessageEvent<Request>) => {
  if (r.type === 'wasm') return void addWasm(r.format, r.bytes);
  try {
    if (r.type === 'encode') {
      const encoded = await runEncode(r);
      return send({ id: r.id, ok: true, encoded }, [encoded.bytes.buffer]);
    }
    if (r.bitmap) {
      held?.close();
      held = r.bitmap;
    }
    const preview = (render(held!, r.doc, r.maxSide).canvas as OffscreenCanvas).transferToImageBitmap();
    send({ id: r.id, ok: true, preview }, [preview]);
  } catch (e) {
    send({ id: r.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
