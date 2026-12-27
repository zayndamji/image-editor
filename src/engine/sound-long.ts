import { ALL_FORMATS, BlobSource, Conversion, Input, Output, StreamTarget } from 'mediabunny';
import type { SoundFormat, SoundSettings } from '../lib/sound';
import { playerTags, soundContainer, soundOutput } from './sound-output';

// For sounds too long to edit. They are read, cut and written piece by piece, so their length doesn't matter.

const home: Record<string, SoundFormat> = { mp3: 'mp3', aac: 'm4a', opus: 'opus', flac: 'flac' };
/** `same` is the kind of file that can hold the sound as it is, if there is one. */
export interface LongInfo { seconds: number; rate: number; channels: number; bitrate: number; same: SoundFormat | null }

const reading = (file: Blob) => new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
export async function longInfo(file: Blob): Promise<LongInfo> {
  const track = await reading(file).getPrimaryAudioTrack();
  if (!track) throw new Error('No sound was found in it.');
  const [seconds, rate, channels, codec, stats] = await Promise.all([track.computeDuration(), track.getSampleRate(), track.getNumberOfChannels(), track.getCodec(), track.computePacketStats(500)]);
  return { seconds, rate, channels, bitrate: stats.averageBitrate, same: home[codec ?? ''] ?? null };
}

/** Writes the sound between two times. Without `settings` it is copied as it is, into the kind of file it fits. */
export async function convertLong(file: Blob, info: LongInfo, settings: SoundSettings | null, from: number, to: number, keepTags: boolean, progress: (share: number) => void, signal: AbortSignal): Promise<{ blob: Blob; format: SoundFormat }> {
  const out = settings ? await soundOutput(settings, info.rate) : null, format = settings?.format ?? info.same!, { type, format: container } = out ?? soundContainer(format);
  if (settings?.format === 'wav' && (to - from) * info.rate * Math.min(2, settings.mono ? 1 : info.channels) * 2 > 4.2e9) throw new Error('This would be larger than a WAV file can be. Choose FLAC, which loses nothing either.');
  let made = new Blob([]);
  const target = new StreamTarget(new WritableStream({ write({ data, position }) { made = new Blob([made.slice(0, position), data.slice(), made.slice(position + data.length)]); } }), { chunked: true, chunkSize: 4 << 20 });
  const job = await Conversion.init({
    input: reading(file), output: new Output({ format: container, target }), tracks: 'primary', showWarnings: false, video: { discard: true },
    ...((from > 0 || to < info.seconds) && { trim: { start: from, end: to } }),
    audio: out ? { codec: out.codec, quality: out.quality, sampleRate: out.sampleRate, numberOfChannels: settings!.mono ? 1 : Math.min(2, info.channels), forceTranscode: true } : {},
    ...(!out && { copy: { mode: 'forced', boundaryPolicy: 'shrink', shiftTolerance: Infinity } }),
    tags: (tags) => (keepTags ? playerTags(tags) : {}),
  });
  if (!job.isValid) throw new Error("This browser can't read this kind of sound.");
  const stop = () => void job.cancel();
  signal.throwIfAborted();
  signal.addEventListener('abort', stop, { once: true });
  job.onProgress = progress;
  try { await job.execute(); } catch (e) { signal.throwIfAborted(); throw e; } finally { signal.removeEventListener('abort', stop); }
  return { blob: new Blob([made], { type }), format };
}
