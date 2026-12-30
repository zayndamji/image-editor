/** Sends ZIP work to a worker. */
import type { Jobs } from './zip-worker';
import ZipWorker from './zip-worker?worker&inline';
import type { Packing, Part, Source } from './zip-write';

export type { Packing, Part, Source };

/** A worker for one piece of work, which may ask several things. Close it afterwards, which frees its memory. */
export function zipWorker(signal?: AbortSignal, tell?: (part: number) => void) {
  signal?.throwIfAborted();
  const worker = new ZipWorker(), waiting = new Map<number, { done: (value: never) => void; fail: (why: unknown) => void }>();
  let id = 0;
  const failAll = (why: unknown) => { for (const w of waiting.values()) w.fail(why); waiting.clear(); };
  const stop = () => { worker.terminate(); failAll(signal!.reason); };
  signal?.addEventListener('abort', stop, { once: true });
  worker.onmessage = ({ data }) => {
    if ('part' in data) return tell?.(data.part);
    const w = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.ok) w?.done(data.result as never); else w?.fail(new Error(data.error));
  };
  worker.onerror = (e) => { e.preventDefault(); failAll(new Error('This is too large for the memory this browser allows.')); };
  const ask = <J extends keyof Jobs>(job: J, ...args: J extends 'writeZip' ? [Source[], Part[], Packing] : Parameters<Jobs[J]>) => new Promise<Awaited<ReturnType<Jobs[J]>>>((done, fail) => {
    waiting.set(++id, { done, fail });
    worker.postMessage({ id, job, args });
  });
  return { ask, close: () => { signal?.removeEventListener('abort', stop); worker.terminate(); } };
}
