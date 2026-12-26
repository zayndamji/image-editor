import { registerAacEncoder } from '@mediabunny/aac-encoder';
import {
  ALL_FORMATS, BufferSource, canEncodeAudio, canEncodeVideo, Conversion, CustomSource, EncodedPacketSink, Input, MkvOutputFormat, MovOutputFormat, Mp4OutputFormat, Output, Quality,
  StreamTarget, VideoSampleSink, WebMOutputFormat, type ConversionOptions, type InputVideoTrack, type VideoSample,
} from 'mediabunny';
import { defaultDoc, type Doc, type Settings } from '../lib/doc';
import { formatName, type VideoFormat } from '../lib/files';
import { encodeGif } from '../lib/gif';
import { fullMatrix, layout } from '../lib/layout';
import { clipRange, evenSize, formatShare, nextBitrate, poorest, videoBitrate, type VideoInfo } from '../lib/video';
import { hdrFilter } from './hdr-gl';
import rampHlg from './ramp-hlg.mp4?inline';
import rampPq from './ramp-pq.mp4?inline';
import type { FromVideoWorker, ToVideoWorker, VideoJob, VideoMade, VideoOpened } from './video-protocol';

type Of<T extends VideoJob['type']> = Extract<VideoJob, { type: T }>;
const send = (m: FromVideoWorker, transfer: Transferable[] = []) => self.postMessage(m, { transfer });

// The page reads the file, because in Safari a worker in a page opened by double-click can't.
let nextRead = 0;
const reads = new Map<number, (b: Uint8Array<ArrayBuffer>) => void>();
const openInput = (size: number) => new Input({
  formats: ALL_FORMATS,
  source: new CustomSource({
    getSize: () => size, prefetchProfile: 'fileSystem',
    read: (start, end) => new Promise((ok) => { reads.set(nextRead, ok); send({ type: 'read', id: nextRead++, start, end }); }),
  }),
});
async function pictureTrack(input: Input) {
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('It has no picture, only sound.');
  return track;
}

/** How this browser shows the built-in grey ramp, and what it says about its colours. */
async function readRamp(kind: 'hlg' | 'pq') {
  const bytes = Uint8Array.from(atob((kind === 'hlg' ? rampHlg : rampPq).split(',')[1]), (c) => c.charCodeAt(0));
  const track = await pictureTrack(new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }));
  const sample = await new VideoSampleSink(track).getSample(0), ctx = new OffscreenCanvas(320, 180).getContext('2d')!;
  if (!sample) throw new Error('This browser could not read HDR colours.');
  sample.draw(ctx, 0, 0);
  const { transfer } = sample.colorSpace;
  sample.close();
  return { transfer, shown: Array.from({ length: 16 }, (_, i) => ctx.getImageData(i * 20 + 10, 90, 1, 1).data[1]) };
}

/** Returns a function that draws a frame with the edits applied. The canvas it returns is used again for the next one. */
function painter(doc: Doc, w: number, h: number, size: { w: number; h: number }, info: VideoInfo) {
  const canvas = new OffscreenCanvas(size.w, size.h), ctx = canvas.getContext('2d', { alpha: false })!;
  const m = fullMatrix(doc, w, h), { out } = layout(doc, w, h), kx = size.w / out.w, ky = size.h / out.h;
  const fix = info.hdr && info.ramp ? hdrFilter(info.hdr, info.ramp) : null;
  ctx.imageSmoothingQuality = 'high';
  return (sample: VideoSample) => {
    ctx.setTransform(m[0] * kx, m[1] * ky, m[2] * kx, m[3] * ky, m[4] * kx, m[5] * ky);
    sample.draw(ctx, 0, 0, w, h);
    return fix ? fix(canvas) : canvas;
  };
}

async function open(job: Of<'open'>, size: number): Promise<VideoOpened> {
  const input = openInput(size), track = await pictureTrack(input), codec = await track.getCodec();
  if (!codec || !(await track.canDecode())) {
    const name = codec === 'hevc' ? 'HEVC (used by iPhones)' : (codec?.toUpperCase() ?? 'an unknown format');
    throw new Error(`This browser can't edit ${name} video.${codec === 'hevc' ? ' Safari and Chrome usually can.' : ''}`);
  }
  const [w, h, duration, stats, wide, sound, color] = await Promise.all([
    track.getDisplayWidth(), track.getDisplayHeight(), track.computeDuration(), track.computePacketStats(120), track.hasHighDynamicRange(), input.getPrimaryAudioTrack(), track.getColorSpace(),
  ]);
  const hdr = wide ? (color.transfer as string) === 'pq' ? 'pq' as const : 'hlg' as const : null;
  const first = await firstFrame(track);
  let ramp: number[] | null = null;
  if (hdr) {
    const { transfer, shown } = await readRamp(hdr);
    // Some files say they are HDR only on the outside. The browser then leaves their signal as it is.
    ramp = transfer === first.colorSpace.transfer ? shown : shown.map((_, i) => (i / (shown.length - 1)) * 255);
  }
  const info: VideoInfo = { duration, fps: stats.averagePacketRate || 30, bitrate: (size * 8) / duration, codec, sound: sound ? ((await sound.getCodec()) ?? 'unknown') : null, hdr, ramp, kind: job.kind };
  const k = Math.min(1, 1280 / Math.max(w, h)), small = { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  const picture = painter(defaultDoc, w, h, small, info)(first);
  first.close();
  return { w, h, info, poster: picture.transferToImageBitmap() };
}
async function firstFrame(track: InputVideoTrack) {
  const sample = await new VideoSampleSink(track).getSample(await track.getFirstTimestamp());
  if (!sample) throw new Error('Its first frame could not be read.');
  return sample;
}

async function thumbs(job: Of<'thumbs'>, size: number) {
  const track = await pictureTrack(openInput(size)), duration = await track.computeDuration(), first = await track.getFirstTimestamp();
  const h = job.height, w = Math.max(1, Math.round((h * (await track.getDisplayWidth())) / (await track.getDisplayHeight())));
  let index = 0;
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(Array.from({ length: job.count }, (_, i) => Math.max(first, ((i + 0.5) * duration) / job.count)))) {
    if (sample) {
      const canvas = new OffscreenCanvas(w, h);
      sample.draw(canvas.getContext('2d')!, 0, 0, w, h);
      sample.close();
      const bitmap = canvas.transferToImageBitmap();
      send({ type: 'thumb', index, bitmap }, [bitmap]);
    }
    index++;
  }
}

async function frame(job: Of<'frame'>, size: number) {
  const track = await pictureTrack(openInput(size)), w = await track.getDisplayWidth(), h = await track.getDisplayHeight();
  const sample = (await new VideoSampleSink(track).getSample(job.time)) ?? (await firstFrame(track));
  const picture = painter(job.doc, w, h, layout(job.doc, w, h).out, job.info)(sample);
  sample.close();
  return picture.transferToImageBitmap();
}

const untouched = JSON.stringify([defaultDoc.shape, defaultDoc.resize]);
const containers = { mp4: Mp4OutputFormat, mov: MovOutputFormat, webm: WebMOutputFormat, mkv: MkvOutputFormat };

/** Writes one file, sending it to the page piece by piece so long videos don't fill the memory. */
async function write(input: Input, to: VideoFormat, attempt: number, expected: number, options: Omit<ConversionOptions, 'input' | 'output'>, progress: (share: number) => void) {
  let size = 0;
  const target = new StreamTarget(new WritableStream({
    write({ data, position }) {
      size = Math.max(size, position + data.length);
      const bytes = data.slice();
      send({ type: 'chunk', attempt, position, bytes }, [bytes.buffer]);
    },
  }), { chunked: true, chunkSize: 4 << 20 });
  // An index at the front lets a video start before it is fully loaded, but needs the whole file in memory.
  const format = to === 'mp4' || to === 'mov' ? new containers[to]({ fastStart: expected < 2e8 ? 'in-memory' : false }) : new containers[to]();
  const conversion = await Conversion.init({ input, output: new Output({ format, target }), tracks: 'primary', tags: {}, showWarnings: false, ...options });
  const lost = conversion.discardedTracks.filter((t) => t.reason !== 'discarded_by_user');
  if (!conversion.isValid || lost.some((t) => t.track.type === 'video')) throw new Error('no picture');
  conversion.onProgress = progress;
  await conversion.execute();
  return { size, soundLost: lost.some((t) => t.track.type === 'audio') };
}

async function convert(job: Of<'convert'>, fileSize: number): Promise<VideoMade> {
  const { doc, info, settings } = job, s = settings?.video ?? null, input = openInput(fileSize), track = await pictureTrack(input);
  const w = await track.getDisplayWidth(), h = await track.getDisplayHeight(), range = clipRange(doc.clip, info.duration), seconds = range.end - range.start;
  const full = layout(doc, w, h).out, shaped = JSON.stringify([doc.shape, doc.resize]) !== untouched, silent = doc.clip.mute || !info.sound;
  const trim = range.trimmed ? { start: range.start, end: range.end } : undefined, share = (n: number) => send({ type: 'progress', share: n });
  const base = { fits: true, kept: false, lowered: false };
  if (s?.format === 'gif') return gif(track, job, w, h, full, range);

  const copy = async (attempt: number, to: VideoFormat): Promise<VideoMade> => {
    try {
      let from = trim;
      if (trim && trim.start > 0) {
        // Start at the first frame that stands on its own, so the sound doesn't begin before the picture.
        const packets = new EncodedPacketSink(track);
        let key = await packets.getKeyPacket(trim.start);
        if (!key || key.timestamp < trim.start - 0.001) key = key ? await packets.getNextKeyPacket(key) : await packets.getFirstKeyPacket();
        if (!key || key.timestamp >= trim.end) throw new Error();
        from = { start: key.timestamp, end: trim.end };
      }
      const r = await write(input, to, attempt, fileSize, {
        trim: from, video: {}, audio: silent ? { discard: true } : {}, copy: { mode: 'forced', boundaryPolicy: 'shrink', shiftTolerance: Infinity },
      }, share);
      if (!r.size) throw new Error();
      return { ...base, width: full.w, height: full.h, to, value: 0, attempt, soundLost: r.soundLost };
    } catch { throw new Error(trim ? 'There is no clean cut inside this part. Turn off the fast trim, or keep a longer part.' : `This ${formatName[info.kind]} file can't be copied without changing it. Use Compress instead.`); }
  };
  if (!s && !shaped && (!trim || doc.clip.fast)) return copy(0, info.kind);

  // Encode again.
  const to = s?.format ?? 'mp4', made = to === 'webm' ? { codec: 'vp9', sound: 'opus' } as const : { codec: 'avc', sound: 'aac' } as const;
  const bits = (quality: number) => videoBitrate(quality, size.w, size.h, fps) * formatShare[to];
  let size = evenSize(full);
  const { fps } = info, sourceRate = info.bitrate * Math.max(1, (full.w * full.h) / (w * h));
  if (!silent && to === 'mp4' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  const limit = s?.mode === 'size' ? s.targetMB * 1e6 : Infinity;
  let soundRate = silent ? 0 : 128_000, rate: number, lowered = false;
  if (s?.mode === 'size') {
    const total = (limit * 8 * 0.98) / seconds;
    if (soundRate) soundRate = total > 800_000 ? 128_000 : total > 300_000 ? 96_000 : 48_000;
    rate = Math.min(bits(100), Math.max(30_000, total - soundRate));
    const k = Math.sqrt(rate / (size.w * size.h * fps * poorest * formatShare[to]));
    if (s.shrink && k < 1) { size = evenSize({ w: Math.max(160, size.w) * k, h: Math.max(160, size.h) * k }); lowered = true; }
  } else {
    rate = bits(s?.quality ?? 85);
    // The original may be in a format that needs fewer bits, so following a very low rate would ruin the picture.
    const cap = Math.max(sourceRate, bits(15));
    if (settings?.neverLarger ?? true) rate = Math.min(rate, cap);
  }
  rate = Math.round(rate); // encoders refuse fractions
  if (!(await canEncodeVideo(made.codec, { width: size.w, height: size.h, quality: new Quality({ bitrate: rate }) }))) {
    throw new Error(`This browser can't make ${to === 'mp4' ? 'an MP4' : 'a WebM'} of ${size.w} × ${size.h} pixels. Choose another format, or make it smaller with Resize.`);
  }
  // Frames go straight to the encoder unless something has to be drawn.
  const draw = shaped || info.hdr || size.w !== w || size.h !== h ? painter(doc, w, h, size, info) : null;
  const tries: (VideoMade & { size: number })[] = [], most = limit === Infinity ? 1 : 5;
  const anySize = () => tries.filter((t) => t.size <= limit).sort((a, b) => b.size - a.size)[0];
  for (let attempt = 0; attempt < most; attempt++) {
    const keepSound = !trim && info.sound === made.sound && limit === Infinity;
    const r = await write(input, to, attempt, ((rate + soundRate) * seconds) / 8, {
      trim,
      video: {
        codec: made.codec, quality: new Quality({ bitrate: rate }), forceTranscode: true, keyFrameInterval: 4,
        ...(draw && { allowTransformationMetadata: false, process: draw, processedWidth: size.w, processedHeight: size.h }),
      },
      audio: silent ? { discard: true } : keepSound ? {} : { codec: made.sound, quality: new Quality({ bitrate: soundRate }), forceTranscode: true },
      ...(trim && { copy: false as const }), // a copied sound could keep some of what was cut
    }, (n) => share(most === 1 ? n : (attempt + n) / (attempt + 1.5)));
    tries.push({ ...base, width: size.w, height: size.h, to, value: rate, attempt, lowered, soundLost: r.soundLost, size: r.size });
    if (limit === Infinity || (r.size <= limit && (r.size > limit * 0.92 || rate >= bits(100)))) break;
    const next = nextBitrate(rate, r.size, limit);
    if (Math.abs(next / rate - 1) < 0.02) break;
    rate = next;
  }
  const best = anySize() ?? { ...tries.sort((a, b) => a.size - b.size)[0], fits: limit === Infinity };
  // Keeping the original is only right when it is as easy to play as what was asked for.
  const easy = info.kind === 'mp4' || info.kind === 'mov' ? 'mp4' : info.kind === 'webm' && to === 'webm' ? 'webm' : null;
  if (settings?.neverLarger && easy && !shaped && !trim && !doc.clip.mute && !info.hdr && best.size >= fileSize) {
    try { return { ...(await copy(most, easy)), kept: true }; } catch { /* keep what was made */ }
  }
  return best;
}

async function gif(track: InputVideoTrack, job: Of<'convert'>, w: number, h: number, full: { w: number; h: number }, range: { start: number; end: number }): Promise<VideoMade> {
  const s = (job.settings as Settings).video, k = Math.min(1, s.width / full.w), size = { w: Math.max(1, Math.round(full.w * k)), h: Math.max(1, Math.round(full.h * k)) };
  const fps = Math.min(s.fps, job.info.fps), count = Math.max(1, Math.round((range.end - range.start) * fps));
  if (count * size.w * size.h * 4 > 1.2e9) throw new Error('This GIF would be too long or too large. Trim the video, or choose a smaller width or fewer frames.');
  const draw = painter(job.doc, w, h, size, job.info), copy = new OffscreenCanvas(size.w, size.h).getContext('2d', { willReadFrequently: true })!, frames: { data: Uint8ClampedArray; delay: number }[] = [];
  const first = await track.getFirstTimestamp();
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(Array.from({ length: count }, (_, i) => Math.max(first, range.start + i / fps)))) {
    if (!sample) continue;
    copy.drawImage(draw(sample), 0, 0);
    sample.close();
    frames.push({ data: copy.getImageData(0, 0, size.w, size.h).data, delay: 1000 / fps });
    send({ type: 'progress', share: (frames.length / count) * 0.6 });
  }
  if (!frames.length) throw new Error('No frames could be read from this video.');
  const bytes = encodeGif(frames, size.w, size.h, 256, (done) => send({ type: 'progress', share: 0.6 + done * 0.4 }));
  send({ type: 'chunk', attempt: 0, position: 0, bytes });
  return { width: size.w, height: size.h, to: 'gif', value: 0, attempt: 0, fits: true, kept: false, lowered: false, soundLost: false };
}

self.onmessage = async ({ data }: MessageEvent<ToVideoWorker>) => {
  if ('answer' in data) {
    reads.get(data.answer)?.(new Uint8Array(data.bytes));
    reads.delete(data.answer);
    return;
  }
  const { job, size } = data;
  try {
    const result = job.type === 'open' ? await open(job, size) : job.type === 'frame' ? await frame(job, size) : job.type === 'convert' ? await convert(job, size) : (await thumbs(job, size), null);
    send({ type: 'done', result }, result instanceof ImageBitmap ? [result] : result && 'poster' in result ? [result.poster] : []);
  } catch (e) { send({ type: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
