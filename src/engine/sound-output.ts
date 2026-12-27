import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { registerFlacEncoder } from '@mediabunny/flac-encoder';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import { canEncodeAudio, FlacOutputFormat, Mp3OutputFormat, Mp4OutputFormat, OggOutputFormat, Quality, WavOutputFormat, type MetadataTags } from 'mediabunny';
import type { SoundFormat, SoundSettings } from '../lib/sound';

const types = { opus: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac' };
const containers = { opus: () => new OggOutputFormat(), mp3: () => new Mp3OutputFormat(), m4a: () => new Mp4OutputFormat({ fastStart: 'in-memory' }), wav: () => new WavOutputFormat(), flac: () => new FlacOutputFormat() };
export const soundContainer = (format: SoundFormat) => ({ format: containers[format](), type: types[format] });

let ownFlac = false;
/** What Mediabunny needs to write a sound file with these settings. Loads our own encoder where the browser has none. */
export async function soundOutput(s: SoundSettings, rate: number) {
  const codec = s.format === 'wav' ? 'pcm-s16' as const : s.format === 'm4a' ? 'aac' as const : s.format, exact = codec === 'pcm-s16' || codec === 'flac';
  if (codec === 'mp3' && !(await canEncodeAudio('mp3'))) registerMp3Encoder();
  if (codec === 'aac' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  // Always our own: WebKit says it can make FLAC, but its files have no usable header, and nothing is lost either way.
  if (codec === 'flac' && !ownFlac) { registerFlacEncoder(); ownFlac = true; }
  if (codec === 'opus' && !(await canEncodeAudio('opus'))) throw new Error("This browser can't make Opus files. Choose MP3 instead.");
  return {
    codec, ...soundContainer(s.format), quality: exact ? undefined : new Quality({ bitrate: s.kbps * 1000 }),
    // Opus works at 48 kHz. MP3 and AAC encoders take few rates, so unusual ones are changed.
    sampleRate: exact ? rate : codec === 'opus' || rate === 48_000 ? 48_000 : 44_100,
  };
}
/** What a music player shows. Location, software and other details are left out. */
export const playerTags = ({ title, artist, album, albumArtist, trackNumber, tracksTotal, discNumber, discsTotal, genre, date, images }: MetadataTags): MetadataTags =>
  ({ title, artist, album, albumArtist, trackNumber, tracksTotal, discNumber, discsTotal, genre, date, images });
