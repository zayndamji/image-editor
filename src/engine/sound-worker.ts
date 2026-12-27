import { conform, joinSounds, mixSounds } from '../lib/audio/combine';
import { loudness, truePeak } from '../lib/loudness';
import { applyOps, blockPeaks, type Channels, type SoundOp } from '../lib/sound';

export type SoundJob =
  | { type: 'keep'; sound: string; channels: Channels; rate: number }
  | { type: 'render'; sound: string; ops: SoundOp[]; measure: boolean }
  /** Keeps a part of an edited sound, for pasting. */
  | { type: 'copy'; clip: string; sound: string; ops: SoundOp[]; from: number; to: number }
  /** Forgets every copied part but these. */
  | { type: 'clips'; keep: string[] }
  | { type: 'drop'; sound: string }
  /** Makes a new sound out of others, each with its edits, and keeps it like an opened one. */
  | { type: 'combine'; sound: string; parts: Part[]; how: { mode: 'join'; fade: number } | { mode: 'mix' } };
/** One sound going into a combined one. `offset` and `db` are used when mixing. */
export interface Part { sound: string; ops: SoundOp[]; offset: number; db: number }
export interface Combined { length: number; rate: number; channels: number }
/** Loudness in LUFS and the true peak in dB. */
export interface Measured { lufs: number; peak: number }
export interface Rendered { channels: Channels; blocks: Float32Array<ArrayBuffer>; measured: Measured | null }
export type SoundReply = { id: number; made?: Rendered; combined?: Combined; error?: string };

/** The opened sounds, unedited. Every edit starts again from these. */
const sounds = new Map<string, { channels: Channels; rate: number }>();
/** Copied parts, which pasted edits take their samples from. */
const clips = new Map<string, { channels: Channels; rate: number }>();
const edited = (id: string, ops: SoundOp[]) => { const s = sounds.get(id)!; return { channels: applyOps(s.channels, s.rate, ops, (c) => clips.get(c)), rate: s.rate }; };

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: SoundJob }>) => {
  const send = (r: Omit<SoundReply, 'id'>, transfer: Transferable[] = []) => self.postMessage({ id, ...r } satisfies SoundReply, { transfer });
  try {
    if (job.type === 'keep') sounds.set(job.sound, { channels: job.channels, rate: job.rate });
    else if (job.type === 'drop') sounds.delete(job.sound);
    else if (job.type === 'combine') {
      const { parts, rate } = conform(job.parts.map((p) => edited(p.sound, p.ops)));
      if (parts.some((c) => !c[0].length)) throw new Error('empty');
      const channels = job.how.mode === 'join' ? joinSounds(parts, rate, job.how.fade) : mixSounds(job.parts.map((p, i) => ({ channels: parts[i], offset: p.offset, db: p.db })), rate);
      sounds.set(job.sound, { channels, rate });
      return send({ combined: { length: channels[0].length, rate, channels: channels.length } });
    }
    else if (job.type === 'copy') {
      const { channels, rate } = edited(job.sound, job.ops);
      clips.set(job.clip, { channels: channels.map((c) => c.slice(Math.round(job.from * rate), Math.round(job.to * rate))), rate });
    } else if (job.type === 'clips') { for (const id of clips.keys()) if (!job.keep.includes(id)) clips.delete(id); }
    else {
      const { channels, rate } = edited(job.sound, job.ops), blocks = blockPeaks(channels);
      const measured = job.measure ? { lufs: loudness(channels, rate), peak: 20 * Math.log10(truePeak(channels)) } : null;
      return send({ made: { channels, blocks, measured } }, [...channels.map((c) => c.buffer), blocks.buffer]);
    }
    send({});
  } catch { send({ error: 'This sound needs more memory than the browser allows.' }); }
};
