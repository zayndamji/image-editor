/** Turns one older video file into an MP4 or WebM. A worker of its own does it, so all its memory goes when it ends. */
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import {
  AudioSample, AudioSampleSource, canEncodeAudio, canEncodeVideo, EncodedAudioPacketSource, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output, Quality, StreamTarget,
  VideoSample, VideoSampleSource, WebMOutputFormat,
} from 'mediabunny';
import { avcCodec, hasNal, hevcCodec, mixDown, shownSize, Timeline } from '../../lib/old';
import { Resampler } from '../../lib/sound';
import { quantizerFor, videoBitrate } from '../../lib/video';
import { obeysQuantizer } from '../quantizer';
import create, { type Ffmpeg } from './ffmpeg.js';

export type ToOldWorker = { file: Blob; wasm: WebAssembly.Module };
export type FromOldWorker =
  /** How much of the file is read, and how many seconds of the video are done. */
  | { type: 'progress'; share: number; seconds: number }
  | { type: 'chunk'; position: number; bytes: Uint8Array<ArrayBuffer> }
  /** `lost` is the kind of sound that had to be left out. */
  | { type: 'done'; kind: 'mp4' | 'webm' | 'm4a'; lost: string | null }
  | { type: 'error'; message: string };
const send = (m: FromOldWorker, transfer: Transferable[] = []) => self.postMessage(m, { transfer });

const quality = 92, soundRate = 192_000;
/** What `_old_step` gives. */
const step = { end: 0, picture: 1, sound: 2, picturePacket: 3, soundPacket: 4 };
/** FFmpeg's numbers for how colours are stored. */
const BT709 = 1, BT470BG = 5, SMPTE170M = 6;

async function open(file: Blob, wasm: WebAssembly.Module) {
  const reader = new FileReaderSync();
  let ffmpeg: Ffmpeg | null = null;
  ffmpeg = await create({
    instantiateWasm(imports, ready) {
      void WebAssembly.instantiate(wasm, imports).then((instance) => ready(instance, wasm));
      return {};
    },
    oldRead(to, at, n) {
      try {
        const bytes = new Uint8Array(reader.readAsArrayBuffer(file.slice(at, at + n)));
        ffmpeg!.HEAPU8.set(bytes, to);
        return bytes.length;
      } catch { return -1; }
    },
  });
  if (ffmpeg._old_open(file.size)) throw new Error('It is damaged, or not a video this editor can read.');
  return ffmpeg;
}

/** H.264 and HEVC can be taken over as they are, when the browser plays them. Gives the name it knows them by. */
async function copyable(codec: string, extra: Uint8Array) {
  const name = codec === 'h264' ? avcCodec(extra) : codec === 'hevc' ? hevcCodec(extra) : null;
  // A raw H.264 stream can carry its setup inside, so it is only known once it is read.
  if (codec === 'h264' && !name) return extra.length ? null : 'avc1.640028';
  if (!name) return null;
  const description = extra[0] === 1 ? extra.slice() : undefined;
  return (await VideoDecoder.isConfigSupported({ codec: name, description })).supported ? name : null;
}

interface Waiting { data: Uint8Array<ArrayBuffer>; key: boolean; time: number; lasts: number }
/**
 * AVI only says in which order pictures are stored, not when each is shown, which differs for some H.264. The browser's
 * decoder shows which comes when, and each takes the next time.
 */
function reorder(config: VideoDecoderConfig, put: (p: Waiting, time: number) => Promise<void>) {
  const waiting: Waiting[] = [], times: number[] = [], shown: (number | undefined)[] = [];
  let fed = 0, ranked = 0, sent = 0, failed = false;
  const decoder = new VideoDecoder({ output: (f) => { shown[f.timestamp] = ranked++; f.close(); }, error: () => { failed = true; } });
  decoder.configure(config);
  const release = async (all: boolean) => {
    while (sent < fed) {
      const rank = shown[sent];
      if (rank === undefined && !all) return;
      const p = waiting.shift()!;
      await put(p, times[rank ?? sent]);
      sent++;
    }
  };
  return {
    async add(p: Waiting) {
      waiting.push(p);
      times.push(p.time);
      if (!failed) decoder.decode(new EncodedVideoChunk({ type: p.key ? 'key' : 'delta', timestamp: fed, data: p.data }));
      fed++;
      while (!failed && decoder.decodeQueueSize > 8) await new Promise((ok) => { decoder.ondequeue = ok; setTimeout(ok, 100); });
      await release(failed);
    },
    async end() {
      if (!failed) await decoder.flush().catch(() => {});
      await release(true);
      if (decoder.state !== 'closed') decoder.close();
    },
  };
}

async function convert({ file, wasm }: ToOldWorker) {
  const f = await open(file, wasm), text = (at: number) => f.UTF8ToString(at);
  const extra = (kind: number) => f.HEAPU8.slice(f._old_extra(kind), f._old_extra(kind) + f._old_extra_size(kind));
  const container = text(f._old_container()), picture = text(f._old_codec(0)), sound = text(f._old_codec(1));

  const turn = f._old_turn() as 0 | 90 | 180 | 270, stored = { w: f._old_width(), h: f._old_height() };
  if (picture && !(stored.w && stored.h)) throw new Error('It is damaged, or not a video this editor can read.');
  const size = picture ? shownSize(stored.w, stored.h, f._old_aspect()) : { w: 2, h: 2 };
  const fps = Math.min(60, Math.max(1, f._old_fps() || 25));
  const name = picture ? await copyable(picture, extra(0)) : null;
  if (picture && !name && !f._old_can_decode(0)) throw new Error(`Its picture is in a format this editor can't read (${picture.toUpperCase()}).`);

  let to: 'mp4' | 'webm' = 'mp4', rate = 0;
  if (picture && !name) {
    // Old formats pack loosely, so the original's own rate says little. This is high for the size of the picture.
    rate = videoBitrate(quality, size.w, size.h, fps);
    const can = (codec: 'avc' | 'vp9') => canEncodeVideo(codec, { width: size.w, height: size.h, quality: new Quality({ bitrate: rate }) });
    if (!(await can('avc'))) {
      if (!(await can('vp9'))) throw new Error(`This browser can't make a video of ${size.w} × ${size.h} pixels.`);
      to = 'webm';
    }
  }
  const audioOnly = !picture;
  const copySound = to === 'mp4' && (sound === 'aac' || sound === 'mp3') && f._old_rate() > 0 && f._old_channels() > 0;
  const hear = copySound || (!!sound && !!f._old_can_decode(1));
  let lost = sound && !hear ? sound.toUpperCase() : null;
  if (audioOnly && !hear) throw new Error('Nothing in it can be read.');
  if (f._old_start(picture ? (name ? 2 : 1) : 0, hear ? (copySound ? 2 : 1) : 0, size.w, size.h)) throw new Error('It is damaged, or not a video this editor can read.');

  let written = 0;
  const target = new StreamTarget(new WritableStream({
    write({ data, position }) {
      written = Math.max(written, position + data.length);
      const bytes = data.slice();
      send({ type: 'chunk', position, bytes }, [bytes.buffer]);
    },
  }), { chunked: true, chunkSize: 4 << 20 });
  // An index at the front lets a video start before it is fully loaded, but needs the whole file in memory.
  const output = new Output({ format: to === 'mp4' ? new Mp4OutputFormat({ fastStart: file.size < 2e8 ? 'in-memory' : false }) : new WebMOutputFormat(), target });
  const coded = picture && !name ? new VideoSampleSource({
    codec: to === 'mp4' ? 'avc' : 'vp9', keyFrameInterval: 5,
    quality: new Quality({ bitrate: rate, ...(to === 'webm' && (await obeysQuantizer('vp9')) && { quantizer: quantizerFor(quality) }) }),
  }) : null;
  const copied = name ? new EncodedVideoPacketSource(picture === 'h264' ? 'avc' : 'hevc') : null;
  if (coded || copied) output.addVideoTrack((coded ?? copied)!, { rotation: turn });
  if (hear && !copySound && to === 'mp4' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  const copiedSound = copySound ? new EncodedAudioPacketSource(sound as 'aac' | 'mp3') : null;
  const codedSound = hear && !copySound ? new AudioSampleSource({ codec: to === 'mp4' ? 'aac' : 'opus', quality: new Quality({ bitrate: soundRate }) }) : null;
  if (hear) output.addAudioTrack((copiedSound ?? codedSound)!);
  await output.start();

  const clock = new Timeline(f._old_begin());
  let pictures = 0, sounds = 0, told = 0;

  // Copied pictures. The times in the file are when each is decoded and when it is shown.
  let described = false, lead = 0, before = 0, order: ReturnType<typeof reorder> | null = null;
  const own = name ? extra(0) : new Uint8Array();
  const putPacket = async (p: Waiting, time: number) => {
    let meta: EncodedVideoChunkMetadata | undefined;
    if (!pictures) meta = { decoderConfig: config(p.data) };
    await copied!.add(new EncodedPacket(p.data, p.key ? 'key' : 'delta', time, p.lasts), meta);
    pictures++;
  };
  const config = (first: Uint8Array): VideoDecoderConfig => ({
    codec: (picture === 'h264' && !own.length && avcCodec(first)) || name!, codedWidth: stored.w, codedHeight: stored.h, displayAspectWidth: size.w, displayAspectHeight: size.h,
    description: own[0] === 1 ? own : undefined,
  });
  // AVI, TS and MPEG files store when each picture is decoded, which the clock follows. The others only need when it is shown.
  const byDecoding = container === 'avi' || container === 'mpegts' || container === 'mpeg';
  const copyPicture = async () => {
    const key = !!f._old_key(), pts = f._old_time(), dts = f._old_dts(), lasts = f._old_lasts() || 1 / fps;
    // Pictures before the first that stands on its own can't be shown.
    if (!described && !key) return;
    let data = f.HEAPU8.slice(f._old_data(), f._old_data() + f._old_size());
    if (!described) {
      described = true;
      lead = byDecoding && Number.isFinite(pts - dts) ? Math.max(0, pts - dts) : 0;
      // Some files keep the setup of a raw stream apart from it.
      if (picture === 'h264' && own.length && own[0] !== 1 && !hasNal(data, 7)) { const all = new Uint8Array(own.length + data.length); all.set(own); all.set(data, own.length); data = all; }
      if (container === 'avi') order = reorder({ ...config(data), displayAspectWidth: undefined, displayAspectHeight: undefined }, putPacket);
    }
    let time: number;
    if (byDecoding) {
      time = clock.at('picture', (Number.isFinite(dts) ? dts : pts) + lead, lasts) ?? before + 1e-4;
      if (!order) time = Math.max(0, time - lead + (Number.isFinite(pts - dts) ? pts - dts : 0));
    } else time = Number.isFinite(pts) ? Math.max(0, pts - f._old_begin()) : before + lasts;
    before = time;
    if (order) await order.add({ data, key, time, lasts });
    else await putPacket({ data, key, time, lasts }, time);
  };

  const showPicture = async () => {
    // A picture that says it comes before the last one follows it instead, so that none is lost.
    const lasts = f._old_lasts() || 1 / fps, time = clock.at('picture', f._old_time(), lasts) ?? clock.at('picture', NaN, lasts)!;
    const matrix = f._old_matrix(), hd = stored.h >= 720 || stored.w >= 1280;
    const space = matrix === BT709 || (hd && matrix !== BT470BG && matrix !== SMPTE170M) ? 'bt709' : 'smpte170m';
    const at = f._old_picture(), bytes = size.w * size.h + 2 * (size.w / 2) * (size.h / 2);
    const frame = new VideoFrame(f.HEAPU8.subarray(at, at + bytes), {
      format: 'I420', codedWidth: size.w, codedHeight: size.h, timestamp: Math.round(time * 1e6), duration: Math.round(lasts * 1e6),
      colorSpace: { matrix: space, primaries: space, transfer: space, fullRange: false },
    });
    const sample = new VideoSample(frame);
    await coded!.add(sample);
    sample.close();
    pictures++;
  };

  // Decoded sound, resampled to a rate the encoders take and put where it belongs.
  let channels = 0, outRate = 0, fromRate = 0, resampler: Resampler | null = null, filled = 0;
  const addSound = async (parts: Float32Array[]) => {
    const n = parts[0].length;
    if (!n) return;
    const data = new Float32Array(n * channels);
    parts.forEach((c, i) => data.set(c, i * n));
    const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels, sampleRate: outRate, timestamp: filled / outRate });
    filled += n;
    await codedSound!.add(sample);
    sample.close();
  };
  const showSound = async () => {
    const n = f._old_sample_count(), from = f._old_sample_rate(), at = f._old_samples() / 4;
    let parts = mixDown(Array.from({ length: f._old_sample_channels() }, (_, c) => f.HEAPF32.slice(at + c * n, at + (c + 1) * n)));
    const time = clock.at('sound', f._old_time(), n / from)!;
    channels ||= parts.length;
    outRate ||= from === 44_100 && to === 'mp4' ? 44_100 : 48_000;
    parts = Array.from({ length: channels }, (_, i) => (channels === 1 && parts.length === 2 ? parts[0].map((v, x) => (v + parts[1][x]) / 2) : parts[Math.min(i, parts.length - 1)]));
    if (from !== fromRate) {
      if (resampler) await addSound(resampler.end());
      fromRate = from;
      resampler = from === outRate ? null : new Resampler(channels, from, outRate);
    }
    // Silence where the file has none, so the rest stays in step with the picture.
    for (let gap = Math.round(time * outRate) - filled; gap > outRate * 0.1; gap = Math.round(time * outRate) - filled) await addSound(Array.from({ length: channels }, () => new Float32Array(Math.min(gap, outRate))));
    await addSound(resampler ? resampler.push(parts) : parts);
    sounds++;
  };
  const copySoundPacket = async () => {
    const rate = f._old_rate(), lasts = f._old_lasts() || (sound === 'mp3' ? (rate < 32_000 ? 576 : 1152) : 1024) / rate;
    const data = f.HEAPU8.slice(f._old_data(), f._old_data() + f._old_size()), time = clock.at('sound', f._old_time(), lasts)!;
    let meta: EncodedAudioChunkMetadata | undefined;
    if (!sounds) {
      const own = extra(1);
      meta = { decoderConfig: { codec: sound === 'mp3' ? 'mp3' : `mp4a.40.${(own.length ? own[0] >> 3 : (data[2] >> 6) + 1) || 2}`, sampleRate: rate, numberOfChannels: f._old_channels(), description: sound === 'aac' && own.length ? own : undefined } };
    }
    await copiedSound!.add(new EncodedPacket(data, 'key', time, lasts), meta);
    sounds++;
  };

  for (let kind = f._old_step(); kind !== step.end; kind = f._old_step()) {
    if (kind === step.picture) await showPicture();
    else if (kind === step.sound) await showSound();
    else if (kind === step.picturePacket) await copyPicture();
    else await copySoundPacket();
    if (performance.now() - told > 100) { told = performance.now(); send({ type: 'progress', share: Math.min(0.99, f._old_read_share()), seconds: Math.max(clock.reached, before) }); }
  }
  // Only assigned inside a function above, which the compiler doesn't follow.
  await (order as ReturnType<typeof reorder> | null)?.end();
  if (resampler) await addSound((resampler as Resampler).end());
  if (picture && !pictures) throw new Error('No picture could be read from it. It may be damaged.');
  if (!picture && !sounds) throw new Error('No sound could be read from it. It may be damaged.');
  if (hear && !sounds) lost = sound.toUpperCase();
  await output.finalize();
  send({ type: 'done', kind: audioOnly ? 'm4a' : to, lost });
}

self.onmessage = ({ data }: MessageEvent<ToOldWorker>) => {
  convert(data).catch((e: unknown) => send({ type: 'error', message: e instanceof WebAssembly.RuntimeError || e instanceof RangeError ? 'It is damaged, or too large to convert in this browser.' : (e as Error).message }));
};
