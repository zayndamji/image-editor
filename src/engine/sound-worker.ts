import { applyOps, peaks, type Channels, type SoundOp } from '../lib/sound';

export type SoundJob =
  | { type: 'keep'; sound: string; channels: Channels; rate: number }
  | { type: 'render'; sound: string; ops: SoundOp[]; points: number }
  | { type: 'drop'; sound: string };
export interface Rendered { channels: Channels; peaks: Float32Array<ArrayBuffer> }
export type SoundReply = { id: number; made?: Rendered; error?: string };

/** The opened sounds, unedited. Every edit starts again from these. */
const sounds = new Map<string, { channels: Channels; rate: number }>();

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: SoundJob }>) => {
  const send = (r: Omit<SoundReply, 'id'>, transfer: Transferable[] = []) => self.postMessage({ id, ...r } satisfies SoundReply, { transfer });
  try {
    if (job.type === 'keep') sounds.set(job.sound, { channels: job.channels, rate: job.rate });
    else if (job.type === 'drop') sounds.delete(job.sound);
    else {
      const { channels: from, rate } = sounds.get(job.sound)!, channels = applyOps(from, rate, job.ops), points = peaks(channels, job.points);
      return send({ made: { channels, peaks: points } }, [...channels.map((c) => c.buffer), points.buffer]);
    }
    send({});
  } catch { send({ error: 'This sound needs more memory than the browser allows.' }); }
};
