/** Runs zip-write off the page. Answers come in the order of the questions. */
import { checkPassword, readLocked, writeZip } from './zip-write';

const jobs = { writeZip, readLocked, checkPassword };
export type Jobs = typeof jobs;
let last: Promise<unknown> = Promise.resolve();

onmessage = ({ data: { id, job, args } }: MessageEvent<{ id: number; job: keyof Jobs; args: unknown[] }>) => {
  last = last.then(async () => {
    try {
      const run = jobs[job] as (...a: unknown[]) => Promise<unknown>;
      postMessage({ id, ok: true, result: await run(...args, ...(job === 'writeZip' ? [(part: number) => postMessage({ id, part })] : [])) });
    } catch (e) { postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e) }); }
  });
};
