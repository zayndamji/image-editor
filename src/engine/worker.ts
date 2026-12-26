import { isUntouched } from '../lib/doc';
import { canStrip, stripMetadata } from '../lib/metadata';
import { addWasm, encode } from './encode';
import type { EncodeResult, Reply, Request } from './protocol';
import { render } from './render';

const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
let held: { source: Blob; bitmap: ImageBitmap } | null = null;

async function decode(source: Blob) {
  if (held?.source === source) return held.bitmap;
  const bitmap = await createImageBitmap(source);
  held?.bitmap.close();
  held = { source, bitmap };
  return bitmap;
}

async function runEncode(r: Extract<Request, { type: 'encode' }>): Promise<EncodeResult> {
  const bitmap = await createImageBitmap(r.source);
  const ctx = render(bitmap, r.doc);
  bitmap.close();
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const out = await encode({ data: image.data, width, height }, r.to, r.settings);
  if (r.from === r.to && isUntouched(r.doc)) {
    const original = stripMetadata(new Uint8Array(await r.source.arrayBuffer()), r.from);
    const good = r.settings.mode === 'quality' || original.length <= r.settings.targetKB * 1000;
    if (good && (original.length <= out.size || r.settings.mode === 'size')) {
      const blob = new Blob([original as Uint8Array<ArrayBuffer>], { type: `image/${r.to}` });
      return { blob, width, height, kept: true, value: out.value, fits: true, clean: canStrip(r.from) };
    }
  }
  const blob = new Blob([out.bytes as Uint8Array<ArrayBuffer>], { type: `image/${r.to}` });
  return { blob, width: out.width, height: out.height, kept: false, value: out.value, fits: out.fits, clean: true };
}

self.onmessage = async ({ data: r }: MessageEvent<Request>) => {
  if (r.type === 'wasm') return void addWasm(r.format, r.bytes);
  try {
    if (r.type === 'encode') return send({ id: r.id, ok: true, encoded: await runEncode(r) });
    const preview = (render(await decode(r.source), r.doc, r.maxSide).canvas as OffscreenCanvas).transferToImageBitmap();
    send({ id: r.id, ok: true, preview }, [preview]);
  } catch (e) {
    send({ id: r.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
