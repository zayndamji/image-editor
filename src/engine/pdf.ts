/** Sends PDF writing to a worker. */
import type { Jobs } from './pdf-worker';
import PdfWriter from './pdf-worker?worker&inline';

export async function writePdf<J extends keyof Jobs>(job: J, ...args: Parameters<Jobs[J]>): Promise<Awaited<ReturnType<Jobs[J]>>> {
  const worker = new PdfWriter();
  try {
    return await new Promise<Awaited<ReturnType<Jobs[J]>>>((done, fail) => {
      worker.onmessage = ({ data }) => (data.ok ? done(data.result) : fail(new Error(data.error)));
      worker.onerror = (e) => { e.preventDefault(); fail(new Error('This is too large for the memory this browser allows.')); };
      worker.postMessage({ job, args });
    });
  } finally { worker.terminate(); }
}
