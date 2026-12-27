import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, canEncodeAudio, Input, Mp3OutputFormat, Mp4OutputFormat, OggOutputFormat, Output, Quality, WavOutputFormat, type MetadataTags,
} from 'mediabunny';
import { mostSamples, type Channels, type SoundOp, type SoundSettings } from '../lib/sound';
import SoundWorker from './sound-worker?worker&inline';
import type { Rendered, SoundJob, SoundReply } from './sound-worker';

/** `size` is the sound's own share when it comes from a video. */
export interface SoundInfo { size: number; seconds: number; rate: number; channels: number; codec: string; bitrate: number; tags: MetadataTags }

let worker: Worker | null = null, next = 0;
const waiting = new Map<number, { ok: (r: Rendered | undefined) => void; no: (e: Error) => void }>();
function ask(job: SoundJob, transfer: Transferable[] = []): Promise<Rendered | undefined> {
  if (!worker) {
    worker = new SoundWorker();
    worker.onmessage = ({ data: r }: MessageEvent<SoundReply>) => {
      const w = waiting.get(r.id);
      waiting.delete(r.id);
      if (r.error) w?.no(new Error(r.error)); else w?.ok(r.made);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      worker = null;
      for (const w of waiting.values()) w.no(new Error('The sound tools stopped working. Open the file again.'));
      waiting.clear();
    };
  }
  return new Promise((ok, no) => { waiting.set(next, { ok, no }); worker!.postMessage({ id: next++, job }, transfer); });
}

const tooLong = () => new Error('It is too long to edit here. About 35 minutes in stereo is the most.');

/** Reads a whole sound into memory, and hands it to the worker that applies edits. */
export async function openSound(id: string, file: Blob): Promise<SoundInfo> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) }), track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error('No sound was found in it.');
  const [codec, tags, guess] = await Promise.all([track.getCodec(), input.getMetadataTags(), track.computeDuration()]);
  let rate = await track.getSampleRate(), channels: Channels;
  if (guess * rate * Math.min(2, await track.getNumberOfChannels()) > mostSamples) throw tooLong();
  if (await track.canDecode()) {
    const start = await track.getFirstTimestamp(), parts: AudioBuffer[] = [];
    let length = 0;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      if (timestamp + buffer.duration <= Math.max(0, start)) continue;
      rate = buffer.sampleRate;
      parts.push(buffer);
      length += buffer.length;
    }
    if (!parts.length) throw new Error('No sound could be read from it.');
    channels = Array.from({ length: Math.min(2, parts[0].numberOfChannels) }, () => new Float32Array(length));
    let at = 0;
    for (const p of parts) {
      channels.forEach((c, i) => c.set(p.getChannelData(Math.min(i, p.numberOfChannels - 1)), at));
      at += p.length;
    }
  } else {
    // The browser may still play formats it doesn't offer for reading piece by piece.
    const whole = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error(`This browser can't read ${codec?.toUpperCase() ?? 'this kind of'} sound.`); });
    channels = Array.from({ length: Math.min(2, whole.numberOfChannels) }, (_, i) => whole.getChannelData(i).slice());
  }
  const seconds = channels[0].length / rate, count = channels.length;
  const size = (await input.getPrimaryVideoTrack()) ? Math.round(((await track.computePacketStats(500)).averageBitrate * seconds) / 8) : file.size;
  held.add(id);
  await ask({ type: 'keep', sound: id, channels, rate }, channels.map((c) => c.buffer));
  return { size, seconds, rate, channels: count, codec: codec ?? 'unknown', bitrate: (size * 8) / seconds, tags };
}
/** Forgets a sound. With the last one, the worker that held them stops, which frees its memory at once. */
export function dropSound(id: string) {
  if (!held.delete(id)) return;
  if (held.size) { void ask({ type: 'drop', sound: id }).catch(() => {}); return; }
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) w.no(new Error('The sound was closed.'));
  waiting.clear();
}
const held = new Set<string>();

/** The sound with edits applied, ready to play or save, and points for drawing it. */
export async function renderSound(id: string, rate: number, ops: SoundOp[], points: number): Promise<{ buffer: AudioBuffer; peaks: Float32Array<ArrayBuffer> }> {
  const made = (await ask({ type: 'render', sound: id, ops, points }))!, length = made.channels[0].length;
  if (!length) throw new Error('Nothing would be left of the sound.');
  if (length * made.channels.length > mostSamples) throw tooLong();
  const buffer = new AudioBuffer({ length, numberOfChannels: made.channels.length, sampleRate: rate });
  made.channels.forEach((c, i) => buffer.copyToChannel(c, i));
  return { buffer, peaks: made.peaks };
}

const types = { opus: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };
/** Writes a sound file. Location, software and other details are left out; `tags` keeps what a music player shows. */
export async function writeSound(buffer: AudioBuffer, s: SoundSettings, tags: MetadataTags, progress: (share: number) => void, signal: AbortSignal): Promise<Blob> {
  const codec = s.format === 'wav' ? 'pcm-s16' as const : s.format === 'm4a' ? 'aac' as const : s.format, rate = buffer.sampleRate;
  if (codec === 'mp3' && !(await canEncodeAudio('mp3'))) registerMp3Encoder();
  if (codec === 'aac' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  if (codec === 'opus' && !(await canEncodeAudio('opus'))) throw new Error("This browser can't make Opus files. Choose MP3 instead.");
  const target = new BufferTarget(), format = s.format === 'wav' ? new WavOutputFormat() : s.format === 'mp3' ? new Mp3OutputFormat() : s.format === 'm4a' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new OggOutputFormat();
  const output = new Output({ format, target });
  const source = new AudioBufferSource({
    codec, ...(codec !== 'pcm-s16' && { quality: new Quality({ bitrate: s.kbps * 1000 }) }),
    transform: {
      numberOfChannels: s.mono ? 1 : buffer.numberOfChannels,
      // Opus works at 48 kHz. MP3 and AAC encoders take few rates, so unusual ones are changed.
      sampleRate: codec === 'pcm-s16' ? rate : codec === 'opus' || rate === 48_000 ? 48_000 : 44_100,
    },
  });
  output.addAudioTrack(source);
  if (s.tags) {
    const { title, artist, album, albumArtist, trackNumber, tracksTotal, discNumber, discsTotal, genre, date, images } = tags;
    output.setMetadataTags({ title, artist, album, albumArtist, trackNumber, tracksTotal, discNumber, discsTotal, genre, date, images });
  }
  await output.start();
  const step = rate * 5;
  for (let at = 0; at < buffer.length; at += step) {
    if (signal.aborted) { await output.cancel(); throw new DOMException('Stopped', 'AbortError'); }
    const part = new AudioBuffer({ length: Math.min(step, buffer.length - at), numberOfChannels: buffer.numberOfChannels, sampleRate: rate });
    for (let c = 0; c < buffer.numberOfChannels; c++) part.copyToChannel(buffer.getChannelData(c).subarray(at, at + part.length), c);
    await source.add(part);
    progress(Math.min(1, (at + step) / buffer.length));
  }
  await output.finalize();
  return new Blob([target.buffer!], { type: types[s.format] });
}
