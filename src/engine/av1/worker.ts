/** Encodes one piece of a video: it gets its frames one by one and sends back the packets. */
import create, { type SvtAv1 } from './svt-av1.js';
import type { Av1Config, FromEncoder, ToEncoder } from './types';

const send = (m: FromEncoder, transfer: Transferable[] = []) => self.postMessage(m, { transfer });
let encoder: SvtAv1, sent = 0;

async function start(wasm: WebAssembly.Module, { width, height, fps, preset, crf, color }: Av1Config) {
  encoder = await create({
    // Compiled once on the page and shared, so each worker starts at once.
    instantiateWasm(imports, ready) {
      void WebAssembly.instantiate(wasm, imports).then((instance) => ready(instance, wasm));
      return {};
    },
  });
  // Further apart than a piece is long, so the key frame at its start is the only one.
  const failed = encoder._enc_open(width, height, Math.round(fps * 1000), 1000, preset, crf, 100_000, 1, 0, 0, color.primaries, color.transfer, color.matrix, color.fullRange ? 1 : 0);
  if (failed) throw new Error(`The video encoder would not start (${failed}).`);
}

/** Sends on every packet that is ready. With `done`, waits for all of them. */
function drain(done: boolean) {
  for (;;) {
    const size = encoder._enc_next(done ? 1 : 0);
    if (size < 0) throw new Error('The video encoder failed.');
    if (!size) return;
    const from = encoder._enc_data(), data = encoder.HEAPU8.slice(from, from + size).buffer, last = encoder._enc_last();
    send({ type: 'packet', data, index: encoder._enc_pts(), key: !!encoder._enc_key() }, [data]);
    if (last) return;
  }
}

async function handle(m: ToEncoder) {
  if (m.type === 'start') await start(m.wasm, m.config);
  else if (m.type === 'frame') {
    encoder.HEAPU8.set(new Uint8Array(m.data), encoder._enc_buffer());
    if (encoder._enc_send(sent++)) throw new Error('The video encoder refused a frame.');
    send({ type: 'took' });
    drain(false);
  } else {
    encoder._enc_end();
    drain(true);
    send({ type: 'done' });
  }
}

let last = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<ToEncoder>) => {
  last = last.then(() => handle(data)).catch((e: unknown) => send({ type: 'error', message: e instanceof Error ? e.message : String(e) }));
};
