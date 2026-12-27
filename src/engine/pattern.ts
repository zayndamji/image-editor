import type { PatternJob, PatternResult } from '../lib/pattern';
import PatternWorker from './pattern-worker?worker&inline';

export const slowPattern = 'This pattern took too long on this text, so it was stopped. Try a simpler one.';
/** Runs one job in its own worker, which is stopped if it takes too long. `stop` drops the job. */
export function startPattern(job: PatternJob, limit = 2000) {
  const worker = new PatternWorker();
  let timer: ReturnType<typeof setTimeout>;
  const stop = () => { clearTimeout(timer); worker.terminate(); };
  const done = new Promise<PatternResult>((resolve, reject) => {
    worker.onmessage = (e) => { stop(); resolve(e.data); };
    worker.onerror = (e) => { e.preventDefault(); stop(); reject(new Error('This pattern could not be run on this text.')); };
    timer = setTimeout(() => { stop(); reject(new Error(slowPattern)); }, limit);
    worker.postMessage(job);
  });
  return { done, stop };
}
