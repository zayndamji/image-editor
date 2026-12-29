import { registerAacEncoder } from '@mediabunny/aac-encoder';
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BufferSource, canEncodeAudio, canEncodeVideo, Conversion, CustomSource, EncodedPacketSink, EncodedVideoPacketSource, Input, MkvOutputFormat, MovOutputFormat, Mp4OutputFormat, Output, Quality,
  StreamTarget, VideoSample, VideoSampleSink, VideoSampleSource, WebMOutputFormat, type ConversionOptions, type InputAudioTrack, type InputVideoTrack,
} from 'mediabunny';
import { defaultDoc, repaints, type Doc, type Music, type Settings } from '../lib/doc';
import { formatName, type VideoFormat } from '../lib/files';
import { encodeGif } from '../lib/gif';
import { webpWriter } from '../lib/webp-anim';
import { webpEncoder } from './webp';
import { layout } from '../lib/layout';
import { layerEnd, layerGain, mixInto } from '../lib/mix';
import { placeAt, playlist, resultSeconds, shade, stepSeconds, type Step } from '../lib/playlist';
import { gain, Resampler, Stretcher, type Channels } from '../lib/sound';
import { SceneFinder, sceneSize } from '../lib/scenes';
import { measure, pyramid, type Grey } from '../lib/steady';
import { slideshowSeconds } from '../lib/slides';
import { aimBelow, av1Crf, containSize, evenSize, formatShare, nextBitrate, nextQuantizer, poorest, quantizerFor, roomToConvert, shareOfOriginal, soundRateFor, videoBitrate, type VideoInfo } from '../lib/video';
import rampHlg from './ramp-hlg.mp4?inline';
import rampHlgAvc from './ramp-hlg-h264.mp4?inline';
import rampPq from './ramp-pq.mp4?inline';
import rampPqAvc from './ramp-pq-h264.mp4?inline';
import { neededRate } from './detail';
import { obeysQuantizer } from './quantizer';
import { writeSlides } from './slides';
import { quietSpans, samplesOf, SoundReader, soundSeconds } from './sound-reader';
import { useSmallest } from './smallest';
import { painter } from './video-paint';
import { oldCodec, onlySound, type FromVideoWorker, type JoinPart, type ToVideoWorker, type Shaking, type VideoJob, type VideoMade, type VideoOpened } from './video-protocol';

type Of<T extends VideoJob['type']> = Extract<VideoJob, { type: T }>;
const send = (m: FromVideoWorker, transfer: Transferable[] = []) => self.postMessage(m, { transfer });

// The page reads the file and sends the parts asked for.
let nextRead = 0;
const reads = new Map<number, (b: Uint8Array<ArrayBuffer>) => void>();
const openInput = (size: number, file = 0) => new Input({
  formats: ALL_FORMATS,
  source: new CustomSource({
    getSize: () => size, prefetchProfile: 'fileSystem',
    read: (start, end) => new Promise((ok) => { reads.set(nextRead, ok); send({ type: 'read', id: nextRead++, file, start, end }); }),
  }),
});
async function pictureTrack(input: Input) {
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error(onlySound);
  return track;
}

/**
 * How this browser shows the built-in grey ramp, and what it says about its colours. There is one in HEVC, as phones
 * make, and one in H.264 for browsers without HEVC. Null when it can read neither.
 */
async function readRamp(kind: 'hlg' | 'pq', hevc: boolean) {
  const [phone, common] = kind === 'hlg' ? [rampHlg, rampHlgAvc] : [rampPq, rampPqAvc];
  for (const file of hevc ? [phone, common] : [common, phone]) {
    const shown = await showRamp(file).catch(() => null);
    if (shown) return shown;
  }
  return null;
}
async function showRamp(file: string) {
  const bytes = Uint8Array.from(atob(file.split(',')[1]), (c) => c.charCodeAt(0));
  const track = await pictureTrack(new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }));
  if (!(await track.canDecode())) return null;
  const sample = await new VideoSampleSink(track).getSample(0), ctx = new OffscreenCanvas(320, 180).getContext('2d')!;
  if (!sample) return null;
  sample.draw(ctx, 0, 0);
  const { transfer } = sample.colorSpace;
  sample.close();
  return { transfer, shown: Array.from({ length: 16 }, (_, i) => ctx.getImageData(i * 20 + 10, 90, 1, 1).data[1]) };
}

/** Draws a decoded frame with the edits applied. `time` is its place in the original. */
function framePainter(doc: Doc, w: number, h: number, size: { w: number; h: number }, info: VideoInfo) {
  const paint = painter(doc, w, h, size, info);
  return (sample: VideoSample, time: number) => paint((ctx) => sample.draw(ctx, 0, 0, w, h), time);
}

async function open(job: Of<'open'>, size: number): Promise<VideoOpened> {
  const input = openInput(size), track = await pictureTrack(input), codec = await track.getCodec();
  // Formats only the converter for old files knows, such as DivX in MP4 or AC-3 sound beside H.264.
  if (!codec) throw new Error(oldCodec);
  const heard = await input.getPrimaryAudioTrack(), sounds = heard && (await heard.getCodec());
  if (heard && (codec === 'avc' || codec === 'hevc') && (!sounds || ((sounds === 'ac3' || sounds === 'eac3') && !(await heard.canDecode())))) throw new Error(oldCodec);
  if (!(await track.canDecode())) {
    const name = codec === 'hevc' ? 'HEVC (used by iPhones)' : codec.toUpperCase();
    throw new Error(`This browser can't edit ${name} video.${codec === 'hevc' ? ' Safari and Chrome usually can.' : ''}`);
  }
  const [w, h, duration, stats, wide, sound, color] = await Promise.all([
    track.getDisplayWidth(), track.getDisplayHeight(), track.computeDuration(), track.computePacketStats(120), track.hasHighDynamicRange(), input.getPrimaryAudioTrack(), track.getColorSpace(),
  ]);
  const hdr = wide ? (color.transfer as string) === 'pq' ? 'pq' as const : 'hlg' as const : null;
  const first = await firstFrame(track);
  let ramp: number[] | null = null;
  if (hdr) {
    const own = await readRamp(hdr, codec === 'hevc');
    // Some files say they are HDR only on the outside. The browser then leaves their signal as it is.
    ramp = own && own.transfer === first.colorSpace.transfer ? own.shown : Array.from({ length: 16 }, (_, i) => (i / 15) * 255);
  }
  const info: VideoInfo = { duration, fps: stats.averagePacketRate || 30, bitrate: (size * 8) / duration, codec, sound: sound ? ((await sound.getCodec()) ?? 'unknown') : null, hdr, ramp, kind: job.kind };
  const k = Math.min(1, 1280 / Math.max(w, h)), small = { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  const picture = framePainter(defaultDoc, w, h, small, info)(first, 0);
  first.close();
  return { w, h, info, poster: picture.transferToImageBitmap() };
}
/** Three stretches of about half a second of the finished picture, spread over the video, to see how detailed it is. */
function samplesOfPicture(track: InputVideoTrack, paint: ReturnType<typeof framePainter>, steps: Step[], seconds: number, speed: number) {
  return [1 / 6, 1 / 2, 5 / 6].map(async function* (part) {
    const { time } = placeAt(steps, speed, seconds * part);
    let n = 0;
    for await (const sample of new VideoSampleSink(track).samples(Math.max(await track.getFirstTimestamp(), time))) {
      const frame = new VideoFrame(paint(sample, time), { timestamp: 0 });
      sample.close();
      yield frame;
      if (++n === 16) return;
    }
  });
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
  const picture = framePainter(job.doc, w, h, layout(job.doc, w, h).out, job.info)(sample, job.time);
  sample.close();
  return picture.transferToImageBitmap();
}

async function frames(job: Of<'frames'>, size: number) {
  const track = await pictureTrack(openInput(size)), w = await track.getDisplayWidth(), h = await track.getDisplayHeight(), { out } = layout(job.doc, w, h), first = await track.getFirstTimestamp();
  const wide = Math.min(out.w, job.width), paint = framePainter(job.doc, w, h, { w: wide, h: Math.max(1, Math.round((out.h * wide) / out.w)) }, job.info);
  let index = 0;
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(job.times.map((t) => Math.max(first, t)))) {
    if (sample) {
      const bitmap = await createImageBitmap(paint(sample, job.times[index]));
      sample.close();
      send({ type: 'thumb', index, bitmap }, [bitmap]);
    }
    index++;
  }
}

const containers = { mp4: Mp4OutputFormat, mov: MovOutputFormat, webm: WebMOutputFormat, mkv: MkvOutputFormat };

/** A file that goes to the page piece by piece, so long videos don't fill the memory. */
function outgoing(to: VideoFormat, attempt: number, expected: number) {
  const made = { size: 0 };
  const target = new StreamTarget(new WritableStream({
    write({ data, position }) {
      made.size = Math.max(made.size, position + data.length);
      const bytes = data.slice();
      send({ type: 'chunk', attempt, position, bytes }, [bytes.buffer]);
    },
  }), { chunked: true, chunkSize: 4 << 20 });
  // An index at the front lets a video start before it is fully loaded, but needs the whole file in memory.
  const format = to === 'mp4' || to === 'mov' ? new containers[to]({ fastStart: expected < 2e8 ? 'in-memory' : false }) : new containers[to]();
  return { output: new Output({ format, target }), made };
}
async function write(input: Input, to: VideoFormat, attempt: number, expected: number, options: Omit<ConversionOptions, 'input' | 'output'>, progress: (share: number) => void) {
  const { output, made } = outgoing(to, attempt, expected);
  const conversion = await Conversion.init({ input, output, tracks: 'primary', tags: {}, showWarnings: false, ...options });
  const lost = conversion.discardedTracks.filter((t) => t.reason !== 'discarded_by_user');
  if (!conversion.isValid || lost.some((t) => t.track.type === 'video')) throw new Error('no picture');
  conversion.onProgress = progress;
  await conversion.execute();
  return { size: made.size, soundLost: lost.some((t) => t.track.type === 'audio') };
}

/** Makes sound louder or quieter while a video is converted. */
const louder = (by: number) => (s: AudioSample) => {
  const channels = samplesOf(s);
  gain(channels, by);
  return soundSample(channels, s.sampleRate, s.timestamp);
};
function soundSample(channels: Channels, sampleRate: number, timestamp: number) {
  const n = channels[0].length, data = new Float32Array(n * channels.length);
  channels.forEach((c, i) => data.set(c, i * n));
  return new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels.length, sampleRate, timestamp });
}

/** `copy` keeps the picture as it is, which only works for one whole clip. */
interface Encoding { to: VideoFormat; copy?: boolean; codec: 'vp9' | 'av1' | 'avc'; quality: Quality; /** Frames a second, at most. */ most?: number; /** Seconds in which each joined clip turns into the next. */ cross?: number; /** Bits per second, about. */ rate: number; soundRate: number; size: { w: number; h: number } }
/** Far apart, because each one costs many bits. Players still jump to any moment within a blink. */
const keyFrameInterval = 10;
/** One step of a clip, ready to be read. */
interface Part extends JoinPart { picture: InputVideoTrack; sound: InputAudioTrack | null; w: number; h: number; step: Step; /** Which of the joined clips it is from. */ clip: number }
const partLength = ({ doc, step }: Part) => stepSeconds(step, doc.clip.speed);
/** A clip's place in the result, for what belongs to all of it: its music and fades. */
interface Span { doc: Doc; from: number; length: number }
const pieces = (p: Omit<Part, 'step' | 'clip'>, clip = 0): Part[] => playlist(p.doc.clip, p.info.duration).map((step) => ({ ...p, step, clip }));

interface Drawn { picture: CanvasImageSource; t: number; lasts: number }
/** Every frame of a step, drawn, with its time in the result counted from the start of the step. */
async function* eachFrame(p: Part, draw: ReturnType<typeof framePainter>, most: number): AsyncGenerator<Drawn> {
  const { start, end, backwards, hold } = p.step, { fps } = p.info, speed = p.doc.clip.speed / 100, length = partLength(p), sink = new VideoSampleSink(p.picture);
  let slot = -1, any = false;
  // Played faster, frames would come too quickly, so only as many are kept as the original had each second.
  const cap = Math.min(most, speed > 1 ? fps : Infinity);
  const wanted = (t: number) => { const now = Math.floor(t * cap + 0.01); if (t >= length || (cap < Infinity && now <= slot)) return false; slot = now; return true; };
  const lasting = (sample: number, t: number) => Math.min(Math.max(sample / speed, 1 / cap), length - t);
  if (hold !== null) {
    const sample = (await sink.getSample(start)) ?? (await firstFrame(p.picture)), n = Math.max(1, Math.round(hold * Math.min(fps, most)));
    for (let i = 0; i < n; i++) yield { picture: draw(sample, start), t: (i * hold) / n, lasts: hold / n };
    sample.close();
    return;
  }
  if (!backwards) {
    for await (const sample of sink.samples(start, end)) {
      const t = any ? (Math.max(sample.timestamp, start) - start) / speed : 0;
      if (!wanted(t)) { sample.close(); continue; }
      any = true;
      const picture = draw(sample, start + t * speed), lasts = lasting(sample.duration, t);
      sample.close();
      yield { picture, t, lasts };
    }
  } else {
    // Frames can only be read forwards, so a few at a time are drawn, kept, and sent the other way round.
    const few = Math.max(4, Math.min(24, Math.floor(6e7 / (p.w * p.h)))) / fps;
    for (let to = end; to > start + 0.0005; to -= few) {
      const from = Math.max(start, to - few), kept: { picture: ImageBitmap; at: number; lasts: number }[] = [];
      for await (const sample of sink.samples(from, to)) {
        const at = Math.max(sample.timestamp, start);
        // The frame showing at `from` began earlier, so it belongs to the next few.
        if (at >= from - 0.0005 && at < to - 0.0005) kept.push({ picture: await createImageBitmap(draw(sample, at)), at, lasts: sample.duration });
        sample.close();
      }
      for (const { picture, at, lasts } of kept.reverse()) {
        const t = any ? Math.max(0, (end - Math.min(end, at + lasts)) / speed) : 0;
        if (wanted(t)) { any = true; yield { picture, t, lasts: lasting(lasts, t) }; }
        picture.close();
      }
    }
  }
  if (!any) throw new Error('No frames could be read from this video.');
}
/** An exact stretch of a sound, with silence where it has none. */
async function readSound(track: InputAudioTrack, from: number, to: number, rate: number, count: number): Promise<Channels> {
  const out: Channels = Array.from({ length: count }, () => new Float32Array(Math.max(0, Math.round((to - from) * rate))));
  for await (const s of new AudioSampleSink(track).samples(from, to)) {
    const raw = inChannels(samplesOf(s), count), at = Math.round((s.timestamp - from) * rate), skip = Math.max(0, -at);
    s.close();
    out.forEach((c, i) => { const part = raw[i].subarray(skip, Math.max(skip, skip + c.length - Math.max(0, at))); if (part.length && at < c.length) c.set(part, Math.max(0, at)); });
  }
  return out;
}
/** Makes one channel of two, or gives a single one to both. */
const inChannels = (raw: Channels, count: number): Channels => Array.from({ length: count }, (_, k) => (count === 1 && raw.length > 1 ? raw[0].map((v, x) => (v + raw[1][x]) / 2) : raw[Math.min(k, raw.length - 1)]));

/** Draws and encodes clips one after the other. Used when time itself changes, such as another speed or parts left out, and for joining. */
async function assemble(parts: Part[], spans: Span[], e: Encoding, attempt: number, progress: (share: number) => void) {
  const laid = spans.flatMap(({ doc, from, length }) => doc.music.map((music) => ({ music, from, length })));
  const clips = Array.from({ length: parts.at(-1)!.clip + 1 }, (_, i) => parts.filter((p) => p.clip === i)), cross = e.cross ?? 0;
  const total = parts.reduce((n, p) => n + partLength(p), 0) - cross * (clips.length - 1), { output, made } = outgoing(e.to, attempt, ((e.rate + e.soundRate) * total) / 8);
  /** How dark a fade makes a moment of the result. */
  const dark = (time: number) => { const s = spans.findLast((x) => time >= x.from - 1e-6); return s ? shade(s.doc.clip, time - s.from, s.length) : 0; }, fades = spans.some((s) => s.doc.clip.fadeIn || s.doc.clip.fadeOut);
  const web = e.to === 'webm' || e.to === 'mkv', [whole] = parts;
  const picture = new VideoSampleSource({ codec: e.codec, quality: e.quality, keyFrameInterval });
  const copied = e.copy ? new EncodedVideoPacketSource((await whole.picture.getCodec())!) : null;
  if (copied) output.addVideoTrack(copied, { rotation: await whole.picture.getRotation(), flip: await whole.picture.getFlip() }); else output.addVideoTrack(picture);
  const readable = await Promise.all(parts.map(async (p) => !!p.sound && !p.doc.clip.mute && (await p.sound.canDecode())));
  const soundLost = parts.some((p, i) => p.sound && !p.doc.clip.mute && !readable[i]);
  const rates = await Promise.all(parts.map((p, i) => (readable[i] ? p.sound!.getSampleRate() : 48_000)));
  const rate = !web && rates.every((r) => r === 44_100) ? 44_100 : 48_000;
  const count = laid.length ? 2 : Math.max(1, ...await Promise.all(parts.map(async (p, i) => (readable[i] ? Math.min(2, await p.sound!.getNumberOfChannels()) : 1))));
  const sound = readable.some(Boolean) || laid.length ? new AudioSampleSource({ codec: web ? 'opus' : 'aac', quality: new Quality({ bitrate: e.soundRate }) }) : null;
  if (sound) output.addAudioTrack(sound);
  await output.start();

  const copyAll = async (to: EncodedVideoPacketSource) => {
    const decoderConfig = (await whole.picture.getDecoderConfig())!;
    for await (const packet of new EncodedPacketSink(whole.picture).packets()) {
      await to.add(packet, { decoderConfig });
      progress(Math.min(1, packet.timestamp / total));
    }
    to.close();
  };
  const drawAll = async () => {
    const canvas = new OffscreenCanvas(e.size.w, e.size.h), ctx = canvas.getContext('2d', { alpha: false })!, shape = layout(parts[0].doc, parts[0].w, parts[0].h).out;
    /** Draws a clip's frame over the whole picture, with bars where its shape differs. */
    const place = (to: OffscreenCanvasRenderingContext2D, made: CanvasImageSource, own: { w: number; h: number }) => {
      to.fillStyle = '#000000';
      if (own.w !== e.size.w || own.h !== e.size.h) to.fillRect(0, 0, e.size.w, e.size.h);
      to.drawImage(made, Math.floor((e.size.w - own.w) / 2), Math.floor((e.size.h - own.h) / 2));
    };
    async function* framesOf(list: Part[]): AsyncGenerator<Drawn & { own: { w: number; h: number } }> {
      let offset = 0;
      for (const p of list) {
        const full = layout(p.doc, p.w, p.h).out, own = full.w === shape.w && full.h === shape.h ? e.size : containSize(full, e.size), draw = framePainter(p.doc, p.w, p.h, own, p.info);
        for await (const f of eachFrame(p, draw, e.most ?? Infinity)) yield { ...f, t: offset + f.t, own };
        offset += partLength(p);
      }
    }
    const put = async (time: number, lasts: number) => {
      const black = fades ? dark(time) : 0;
      if (black) { ctx.fillStyle = '#000000'; ctx.globalAlpha = black; ctx.fillRect(0, 0, e.size.w, e.size.h); ctx.globalAlpha = 1; }
      const frame = new VideoSample(canvas, { timestamp: time, duration: lasts });
      await picture.add(frame);
      frame.close();
      progress(time / total);
    };
    // While one clip turns into the next, both are read. The next one waits in a picture of its own.
    const coming = cross ? new OffscreenCanvas(e.size.w, e.size.h).getContext('2d', { alpha: false })! : null;
    let from = 0, now = framesOf(clips[0]);
    for (const [i, list] of clips.entries()) {
      const length = list.reduce((n, p) => n + partLength(p), 0), last = i === clips.length - 1, turn = last ? Infinity : length - cross;
      const next = last ? null : framesOf(clips[i + 1]);
      let ahead: Awaited<ReturnType<typeof now.next>> | null = null;
      for await (const f of now) {
        if (i && cross && f.t < cross - 1e-6) continue; // shown already, while the clip before it ended
        place(ctx, f.picture, f.own);
        if (next && coming && f.t >= turn) {
          const into = f.t - turn;
          ahead ??= await next.next();
          while (!ahead.done && ahead.value.t <= into + 1e-6) { place(coming, ahead.value.picture, ahead.value.own); ahead = await next.next(); }
          ctx.globalAlpha = Math.min(1, into / cross);
          ctx.drawImage(coming.canvas, 0, 0);
          ctx.globalAlpha = 1;
        }
        await put(from + f.t, f.lasts);
      }
      from += length - (last ? 0 : cross);
      if (next) { await next.return(undefined); now = framesOf(clips[i + 1]); }
    }
    picture.close();
  };
  const hearAll = async () => {
    if (!sound) return;
    const layers = laid.map((l) => ({ ...l, reader: new SoundReader(l.music.sound.file, rate, l.music.loop) }));
    /** Adds the music to a finished piece of sound that starts at sample `start`. */
    const addMusic = async (out: Channels, start: number) => {
      for (const { music, from, length, reader } of layers) {
        const { seconds } = music.sound, first = Math.round((from + music.at) * rate), last = Math.round((from + layerEnd(music, seconds, length)) * rate);
        const a = Math.max(start, first), b = Math.min(start + out[0].length, last);
        if (b > a) mixInto(out.map((c) => c.subarray(a - start, b - start)), await reader.next(b - a), rate, a / rate - from, (t) => layerGain(music, seconds, length, t));
      }
    };
    let sent = 0, offset = 0, held: Channels[] = [], heldFrames = 0, tail: Channels | null = null, tailFilled = 0;
    const flush = async () => {
      if (!heldFrames) return;
      const all = Array.from({ length: count }, () => new Float32Array(heldFrames));
      let at = 0;
      for (const h of held) { all.forEach((c, i) => c.set(h[i], at)); at += h[0].length; }
      await addMusic(all, sent);
      if (fades) for (let i = 0; i < heldFrames; i++) { const k = 1 - dark((sent + i) / rate); if (k < 1) for (const c of all) c[i] *= k; }
      const s = soundSample(all, rate, sent / rate);
      sent += heldFrames;
      held = []; heldFrames = 0;
      await sound.add(s);
      s.close();
    };
    /** Sends sound on, but never past the end of the clip it belongs to. */
    const emit = async (c: Channels, limit: number) => {
      const n = Math.min(c[0].length, limit - sent - heldFrames);
      if (n <= 0) return;
      held.push(c.map((v) => v.subarray(0, n)));
      heldFrames += n;
      if (heldFrames > rate / 2) await flush();
    };
    // The end of a clip that the next one is heard over, already getting quieter.
    let ending: Channels | null = null, begun = 0;
    const plain = emit;
    for (const [i, p] of parts.entries()) {
      const { start, end, backwards, hold } = p.step, speed = p.doc.clip.speed / 100, firstOf = i === 0 || parts[i - 1].clip !== p.clip, over = Math.round(cross * rate);
      if (firstOf && i && over) { offset -= cross; begun = sent + heldFrames; ending = tail; tail = null; }
      offset += partLength(p);
      const limit = Math.round(offset * rate), lastClip = p.clip === clips.length - 1, clipEnd = Math.round((offset + parts.slice(i + 1).filter((x) => x.clip === p.clip).reduce((n, x) => n + partLength(x), 0)) * rate);
      /** Like `plain`, with what turns into the next clip kept back, and the end of the one before added. */
      const emit = async (c: Channels, most: number) => {
        if (!over) return plain(c, most);
        const at = sent + heldFrames + (tail ? tailFilled : 0), n = Math.min(c[0].length, most - at);
        if (n <= 0) return;
        c = c.map((v) => v.slice(0, n));
        if (ending) { const e = ending; c.forEach((v, k) => { for (let x = 0; x < n; x++) { const y = at + x - begun; if (y >= over) break; v[x] = v[x] * (y / over) + e[k][y]; } }); }
        const keep = lastClip ? n : Math.max(0, Math.min(n, clipEnd - over - at));
        if (keep) await plain(c.map((v) => v.subarray(0, keep)), most);
        if (keep < n) {
          if (!tail) { tail = Array.from({ length: count }, () => new Float32Array(over)); tailFilled = 0; }
          const t = tail, base = tailFilled;
          c.forEach((v, k) => { for (let x = keep; x < n; x++) { const y = base + x - keep; if (y < over) t[k][y] = v[x] * (1 - y / over); } });
          tailFilled += n - keep;
        }
      };
      if (readable[i] && hold === null) {
        let from = 0, read = 0, resampler: Resampler | null = null, stretcher: Stretcher | null = null;
        const pass = async (c: Channels, last = false) => {
          if (resampler) c = last ? resampler.end() : resampler.push(c);
          if (stretcher) { if (c[0].length) await emit(stretcher.push(c), limit); if (last) await emit(stretcher.end(), limit); } else await emit(c, limit);
        };
        const prepare = (own: number) => {
          from = own;
          if (from !== rate) resampler = new Resampler(count, from, rate);
          if (speed !== 1) stretcher = new Stretcher(rate, count, speed);
        };
        if (backwards) {
          prepare(await p.sound!.getSampleRate());
          for (let to = end; to > start + 0.0005; to -= 4) {
            const c = await readSound(p.sound!, Math.max(start, to - 4), to, from, count);
            for (const v of c) v.reverse();
            gain(c, p.doc.clip.volume);
            await pass(c);
          }
        } else for await (const s of new AudioSampleSink(p.sound!).samples(start, end)) {
          if (!from) prepare(s.sampleRate);
          const raw = samplesOf(s), n = s.numberOfFrames, at = Math.round((s.timestamp - start) * from), most = Math.round((end - start) * from);
          s.close();
          // Sound that is missing becomes silence, so the rest stays in step with the picture.
          if (at - read > from * 0.02) { await pass(Array.from({ length: count }, () => new Float32Array(at - read))); read = at; }
          const skip = at < 0 ? -at : 0, take = Math.min(n, skip + most - read);
          if (take <= skip) continue;
          const c = inChannels(raw, count).map((v) => v.slice(skip, take));
          gain(c, p.doc.clip.volume);
          read += take - skip;
          await pass(c);
        }
        if (from) await pass(Array.from({ length: count }, () => new Float32Array(0)), true);
      }
      const missing = () => limit - sent - heldFrames - (tail ? tailFilled : 0);
      while (missing() > 0) await emit(Array.from({ length: count }, () => new Float32Array(Math.min(rate, missing()))), limit);
    }
    await flush();
    sound.close();
  };
  await Promise.all([copied ? copyAll(copied) : drawAll(), hearAll()]);
  await output.finalize();
  return { size: made.size, soundLost };
}

/** Puts clips after each other. The first one sets the size, and the others fit inside it. */
async function join(job: Of<'join'>, sizes: number[]): Promise<VideoMade> {
  const parts: Omit<Part, 'step' | 'clip'>[] = await Promise.all(job.parts.map(async (p, i) => {
    const input = openInput(sizes[i], i), picture = await pictureTrack(input);
    return { ...p, picture, sound: await input.getPrimaryAudioTrack(), w: await picture.getDisplayWidth(), h: await picture.getDisplayHeight() };
  }));
  const size = evenSize(layout(parts[0].doc, parts[0].w, parts[0].h).out), fps = Math.max(...parts.map((p) => p.info.fps));
  const can = async (to: 'webm' | 'mp4') => canEncodeVideo(to === 'webm' ? 'vp9' : 'avc', { width: size.w, height: size.h, quality: new Quality({ bitrate: Math.round(videoBitrate(85, size.w, size.h, fps) * formatShare[to]) }) });
  const to = (await can('mp4')) ? 'mp4' : (await can('webm')) ? 'webm' : null;
  if (!to) throw new Error(`This browser can't make a video of ${size.w} × ${size.h} pixels. Make the first clip smaller with Resize.`);
  if (to === 'mp4' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  const rate = Math.round(videoBitrate(85, size.w, size.h, fps) * formatShare[to]);
  const spans: Span[] = [];
  let from = 0;
  const lengths = parts.map(({ doc, info }) => resultSeconds(doc.clip, info.duration)), turn = job.turn === 'none' ? 0 : Math.min(job.seconds, Math.min(...lengths) / 2), cross = job.turn === 'cross' ? turn : 0;
  for (const [i, p] of parts.entries()) {
    // Through black, each clip fades by itself: half of the time out, half in.
    const { clip } = p.doc, half = job.turn === 'black' ? turn / 2 : 0, doc = { ...p.doc, clip: { ...clip, fadeIn: i ? Math.max(half, clip.fadeIn) : clip.fadeIn, fadeOut: i < parts.length - 1 ? Math.max(half, clip.fadeOut) : clip.fadeOut } };
    spans.push({ doc, from, length: lengths[i] });
    from += lengths[i] - cross;
  }
  const codec = to === 'webm' ? 'vp9' as const : 'avc' as const, quality = new Quality({ bitrate: rate, ...(codec === 'vp9' && (await obeysQuantizer('vp9')) && { quantizer: quantizerFor(85) }) });
  const r = await assemble(parts.flatMap((p, i) => pieces(p, i)), spans, { to, codec, quality, rate, soundRate: 192_000, size, cross }, 0, (n) => send({ type: 'progress', share: n }));
  return { width: size.w, height: size.h, to, value: rate, attempt: 0, fits: true, kept: false, lowered: false, soundLost: r.soundLost };
}

async function shake(size: number): Promise<Shaking> {
  const track = await pictureTrack(openInput(size)), duration = await track.computeDuration(), w = 256, h = Math.max(32, Math.round((w * (await track.getDisplayHeight())) / (await track.getDisplayWidth())));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })!, out: Shaking = { times: [], motions: [] };
  ctx.imageSmoothingQuality = 'high';
  let before: Grey[] | null = null;
  for await (const sample of new VideoSampleSink(track).samples()) {
    const time = sample.timestamp;
    sample.draw(ctx, 0, 0, w, h);
    sample.close();
    const { data } = ctx.getImageData(0, 0, w, h), now = pyramid({ w, h, data: Float32Array.from({ length: w * h }, (_, i) => 0.3 * data[i * 4] + 0.6 * data[i * 4 + 1] + 0.1 * data[i * 4 + 2]) });
    out.times.push(time);
    out.motions.push(before && measure(before, now));
    before = now;
    send({ type: 'progress', share: Math.min(1, time / duration) });
  }
  if (out.times.length < 3) throw new Error('This video is too short to steady.');
  return out;
}

async function scenes(size: number, sensitivity: number): Promise<number[]> {
  const track = await pictureTrack(openInput(size)), duration = await track.computeDuration(), { w, h } = sceneSize, finder = new SceneFinder();
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'medium';
  for await (const sample of new VideoSampleSink(track).samples()) {
    const time = sample.timestamp;
    sample.draw(ctx, 0, 0, w, h);
    sample.close();
    finder.push(time, ctx.getImageData(0, 0, w, h).data);
    send({ type: 'progress', share: Math.min(1, time / duration) });
  }
  return finder.cuts(sensitivity);
}

async function slides({ pictures, options: o, music }: Of<'slides'>): Promise<VideoMade> {
  const can = (codec: 'avc' | 'vp9') => canEncodeVideo(codec, { width: o.w, height: o.h, quality: new Quality({ bitrate: videoBitrate(75, o.w, o.h, 30) }) });
  const to = (await can('avc')) ? 'mp4' as const : (await can('vp9')) ? 'webm' as const : null;
  if (!to) throw new Error(`This browser can't make a video of ${o.w} × ${o.h} pixels. Choose a smaller size.`);
  if (music && to === 'mp4' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  const rate = videoBitrate(75, o.w, o.h, 30), { output, made } = outgoing(to, 0, (rate * slideshowSeconds(pictures.length, o)) / 8);
  await writeSlides(output, pictures, o, music, { codec: to === 'mp4' ? 'avc' : 'vp9', sound: to === 'mp4' ? 'aac' : 'opus', quality: new Quality({ bitrate: rate }) }, (n) => send({ type: 'progress', share: n }));
  return { width: o.w, height: o.h, to, value: Math.round((made.size * 8) / slideshowSeconds(pictures.length, o)), attempt: 0, fits: true, kept: false, lowered: false, soundLost: false };
}

async function convert(job: Of<'convert'>, fileSize: number): Promise<VideoMade> {
  const { doc, info, settings } = job, s = settings?.video ?? null, input = openInput(fileSize), track = await pictureTrack(input);
  const w = await track.getDisplayWidth(), h = await track.getDisplayHeight(), steps = playlist(doc.clip, info.duration), range = { start: steps[0].start, end: steps[0].end };
  const speed = doc.clip.speed / 100, seconds = resultSeconds(doc.clip, info.duration), faded = doc.clip.fadeIn > 0 || doc.clip.fadeOut > 0;
  /** Whether it is more than one plain stretch, so that it has to be put together. */
  const cut = steps.length > 1 || steps[0].backwards || faded, volume = info.sound ? doc.clip.volume : 0;
  const full = layout(doc, w, h).out, shaped = repaints(doc), silent = (doc.clip.mute || !info.sound) && !doc.music.length, laid = doc.music, spans: Span[] = [{ doc, from: 0, length: seconds }];
  const trim = !cut && (range.start > 0 || range.end < info.duration) ? range : undefined, share = (n: number) => send({ type: 'progress', share: n });
  const base = { fits: true, kept: false, lowered: false };
  if (s?.format === 'gif' || s?.format === 'webp') return pictures(s.format, track, job, w, h, full, steps, seconds);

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
        trim: from, video: {},
        audio: silent ? { discard: true } : volume ? { process: louder(volume), forceTranscode: true, codec: to === 'webm' || to === 'mkv' ? 'opus' : 'aac', quality: new Quality({ bitrate: 192_000 }) } : {},
        copy: { mode: volume && !silent ? 'preferred' : 'forced', boundaryPolicy: 'shrink', shiftTolerance: Infinity },
      }, share);
      if (!r.size) throw new Error();
      return { ...base, width: full.w, height: full.h, to, value: 0, attempt, soundLost: r.soundLost };
    } catch { throw new Error(trim ? 'There is no clean cut inside this part. Turn off the fast trim, or keep a longer part.' : s ? `The picture or sound in this ${formatName[info.kind]} file doesn't fit into ${formatName[to]}. Choose another format, or "A quality".` : `This ${formatName[info.kind]} file can't be copied without changing it. Use Compress instead.`); }
  };
  if (!s && !shaped && !cut && !trim && speed === 1 && laid.length) {
    if (info.kind !== 'webm' && info.kind !== 'mkv' && !(await canEncodeAudio('aac'))) registerAacEncoder();
    const parts = pieces({ doc, info, picture: track, sound: await input.getPrimaryAudioTrack(), w, h });
    const r = await assemble(parts, spans, { to: info.kind, copy: true, codec: 'avc', quality: new Quality({ bitrate: info.bitrate }), rate: info.bitrate, soundRate: 192_000, size: full }, 0, share);
    return { ...base, width: full.w, height: full.h, to: info.kind, value: 0, attempt: 0, soundLost: r.soundLost };
  }
  if (!s && !shaped && !cut && !laid.length && speed === 1 && (!trim || doc.clip.fast)) {
    if (volume && !silent && info.kind !== 'webm' && info.kind !== 'mkv' && !(await canEncodeAudio('aac'))) registerAacEncoder();
    return copy(0, info.kind);
  }

  if (s?.mode === 'copy') {
    if (shaped || cut || laid.length || speed !== 1 || (trim && !doc.clip.fast)) throw new Error('Your edits change the picture, so it has to be made again. Choose "A quality" instead.');
    const to = s.format === 'av1' || s.format === 'smallest' ? 'webm' : s.format;
    if (volume && !silent && to !== 'webm' && to !== 'mkv' && !(await canEncodeAudio('aac'))) registerAacEncoder();
    return copy(0, to);
  }

  // Encode again.
  const format = s?.format ?? 'mp4', to: VideoFormat = format === 'av1' || format === 'smallest' ? 'webm' : format;
  const codec = to !== 'webm' ? 'avc' as const : format === 'av1' || format === 'smallest' ? 'av1' as const : 'vp9' as const, soundCodec = to === 'webm' ? 'opus' as const : 'aac' as const;
  const bits = (quality: number) => videoBitrate(quality, size.w, size.h, fps) * formatShare[format];
  let size = evenSize(full);
  const fps = Math.min(s?.rate ?? Infinity, info.fps * Math.min(1, speed)), slower = !!s?.rate && s.rate < info.fps * Math.max(1, speed) - 0.01, sourceRate = info.bitrate * speed * Math.max(1, (full.w * full.h) / (w * h));
  if (!silent && to !== 'webm' && !(await canEncodeAudio('aac'))) registerAacEncoder();
  const limit = s?.mode === 'size' ? s.targetMB * 1e6 : Infinity, quality = s?.quality ?? 85;
  // A quantizer keeps the quality steady and lets the size follow the video. Only some browsers have one that works.
  // Our own encoder for the smallest files always takes a quantizer.
  const slow = format === 'smallest';
  const steady = slow || (codec !== 'avc' && (await obeysQuantizer(codec)));
  const own = info.sound && !laid.length ? await input.getPrimaryAudioTrack() : null, had = own ? (await own.computePacketStats(200)).averageBitrate : null;
  const onlyConverts = settings?.smaller === false;
  let soundRate = silent ? 0 : s?.soundRate ?? soundRateFor(quality, had), rate: number, lowered = false;
  if (s?.mode === 'size') {
    const total = (limit * 8 * 0.98) / seconds;
    if (soundRate && !s.soundRate) soundRate = total > 800_000 ? 128_000 : total > 300_000 ? 96_000 : 48_000;
    rate = Math.min(bits(100), Math.max(30_000, total - soundRate));
    const k = Math.sqrt(rate / (size.w * size.h * fps * poorest * formatShare[format]));
    if (s.shrink && k < 1) { size = evenSize({ w: Math.max(160, size.w) * k, h: Math.max(160, size.h) * k }); lowered = true; }
  } else {
    // H.264 encoders ignore a quantizer, so how much data the look needs is found out with VP9, on a few short stretches.
    const needed = codec === 'avc' && (await obeysQuantizer('vp9')) ? await neededRate(samplesOfPicture(track, framePainter(doc, w, h, size, info), steps, seconds, doc.clip.speed), { ...size, fps, quantizer: quantizerFor(quality), keyEvery: keyFrameInterval }) : null;
    rate = needed === null ? bits(quality) : Math.max(needed / formatShare.webm, bits(quality) / 4);
    // The original may be in a format that needs fewer bits, so following a very low rate would ruin the picture.
    if (onlyConverts) rate = Math.min(rate, roomToConvert(sourceRate, info.codec, format));
    else if (settings?.neverLarger ?? true) rate = Math.min(rate, Math.max(s ? aimBelow(sourceRate, info.codec, format, quality) : sourceRate, bits(15)));
  }
  rate = Math.round(rate); // encoders refuse fractions
  // The first guess for a file size is the quality that usually needs this many bits.
  let q = s?.mode === 'size' ? nextQuantizer([{ q: quantizerFor(55), size: bits(55) }], rate) : quantizerFor(quality);
  const wish = () => new Quality({ bitrate: rate, ...(steady && { quantizer: q }) });
  const smallest = slow ? useSmallest(job.av1!, fps, Math.max(1, Math.round(fps * seconds))) : null;
  if (!(await canEncodeVideo(codec, { width: size.w, height: size.h, quality: wish() }))) {
    throw new Error(`This browser can't make ${to !== 'webm' ? `an ${formatName[to]}` : codec === 'av1' ? 'an AV1 video' : 'a WebM'} of ${size.w} × ${size.h} pixels. Choose another format, or make it smaller with Resize.`);
  }
  // Frames go straight to the encoder unless something has to be drawn.
  const parts: Part[] | null = speed === 1 && !cut && !laid.length && !slower ? null : pieces({ doc, info, picture: track, sound: await input.getPrimaryAudioTrack(), w, h });
  const paint = shaped || info.hdr || size.w !== w || size.h !== h ? framePainter(doc, w, h, size, info) : null;
  const begin = trim ? trim.start : Math.max(0, await input.getFirstTimestamp()); // a conversion counts from here
  const draw = paint && ((sample: VideoSample) => paint(sample, begin + sample.timestamp));
  // Steady quality can come out larger than the original, which most people don't want, so that is a limit too.
  const ceiling = limit < Infinity || !steady ? limit : onlyConverts ? (roomToConvert(sourceRate, info.codec, format) * seconds) / 8 : settings?.neverLarger ?? true ? (sourceRate * shareOfOriginal(quality) * seconds) / 8 : limit;
  const tries: (VideoMade & { size: number; q: number })[] = [], most = limit < Infinity ? 5 : ceiling < Infinity ? 3 : 1;
  const anySize = () => tries.filter((t) => t.size <= limit).sort((a, b) => (limit === Infinity ? a.size - b.size : b.size - a.size))[0];
  for (let attempt = 0; attempt < most; attempt++) {
    const keepSound = !trim && !volume && info.sound === soundCodec && limit === Infinity && !s?.soundRate;
    const done = (n: number) => share(ceiling === Infinity ? n : (attempt + n) / (attempt + (limit === Infinity ? 1.05 : 1.5)));
    const reading = smallest ? smallest.watch(done) : done;
    const r = parts ? await assemble(parts, spans, { to, codec, quality: wish(), rate, soundRate, size, ...(slower && { most: s!.rate! }) }, attempt, reading) : await write(input, to, attempt, ((rate + soundRate) * seconds) / 8, {
      trim,
      video: {
        codec, quality: wish(), forceTranscode: true, keyFrameInterval,
        ...(draw && { allowTransformationMetadata: false, process: draw, processedWidth: size.w, processedHeight: size.h }),
      },
      audio: silent ? { discard: true } : keepSound ? {} : { codec: soundCodec, quality: new Quality({ bitrate: soundRate }), forceTranscode: true, ...(volume && { process: louder(volume) }) },
      ...(trim && { copy: false as const }), // a copied sound could keep some of what was cut
    }, reading);
    tries.push({ ...base, width: size.w, height: size.h, to, value: Math.round((r.size * 8) / seconds), attempt, lowered, soundLost: r.soundLost, size: r.size, q });
    if (r.size <= ceiling && (limit === Infinity || r.size > limit * 0.92 || (steady ? q <= quantizerFor(100) : rate >= bits(100)))) break;
    if (steady) {
      const next = limit === Infinity ? Math.min(quantizerFor(15), nextQuantizer(tries, ceiling)) : Math.max(quantizerFor(100), nextQuantizer(tries, limit));
      // Our encoder has fewer steps, and the same one again would take long and change nothing.
      if (tries.some((t) => (slow ? av1Crf(t.q) === av1Crf(next) : t.q === next))) break;
      q = next;
    } else {
      const next = nextBitrate(rate, r.size, limit);
      if (limit === Infinity || Math.abs(next / rate - 1) < 0.02) break;
      rate = next;
    }
  }
  const best = anySize() ?? { ...tries.sort((a, b) => a.size - b.size)[0], fits: limit === Infinity };
  // Keeping the original is only right when it is as easy to play as what was asked for.
  const easy = info.kind === 'mp4' || info.kind === 'mov' ? 'mp4' : info.kind === 'webm' && to === 'webm' ? 'webm' : null;
  if (settings?.neverLarger && easy && to !== 'mov' && to !== 'mkv' && !slower && !shaped && !trim && !cut && !laid.length && !doc.clip.mute && !volume && speed === 1 && !info.hdr && best.size >= fileSize) {
    try { return { ...(await copy(most, easy)), kept: true }; } catch { /* keep what was made */ }
  }
  return best;
}

/** A GIF or animated WebP: each frame as a picture, without sound. */
async function pictures(to: 'gif' | 'webp', track: InputVideoTrack, job: Of<'convert'>, w: number, h: number, full: { w: number; h: number }, steps: Step[], seconds: number): Promise<VideoMade> {
  const s = (job.settings as Settings).video, k = Math.min(1, s.width / full.w), size = { w: Math.max(1, Math.round(full.w * k)), h: Math.max(1, Math.round(full.h * k)) };
  const { clip } = job.doc, fps = Math.min(s.fps, job.info.fps), count = Math.max(1, Math.round(seconds * fps)), times = Array.from({ length: count }, (_, i) => placeAt(steps, clip.speed, i / fps).time);
  // A GIF is made from all its frames at once. A WebP takes them one at a time, so it can be longer.
  if (count * size.w * size.h * 4 > (to === 'gif' ? 1.2e9 : 6e9)) throw new Error(`This ${formatName[to]} would be too long or too large. Trim the video, or choose a smaller width or fewer frames.`);
  const webp = to === 'webp' ? webpWriter(size.w, size.h, await webpEncoder(job.webp!, s.quality)) : null;
  const draw = framePainter(job.doc, w, h, size, job.info), copy = new OffscreenCanvas(size.w, size.h).getContext('2d', { willReadFrequently: true })!, frames: { data: Uint8ClampedArray; delay: number }[] = [];
  const first = await track.getFirstTimestamp();
  let next = 0;
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(times.map((t) => Math.max(first, t)))) {
    const time = times[next++];
    if (!sample) continue;
    copy.drawImage(draw(sample, time), 0, 0);
    const black = shade(clip, (next - 1) / fps, seconds);
    if (black) { copy.globalAlpha = black; copy.fillRect(0, 0, size.w, size.h); copy.globalAlpha = 1; }
    sample.close();
    const frame = { data: copy.getImageData(0, 0, size.w, size.h).data, delay: 1000 / fps };
    // WebP counts whole milliseconds, so each frame ends where it should and the errors don't add up.
    if (webp) await webp.add(frame.data, Math.round((1000 * (webp.count + 1)) / fps) - Math.round((1000 * webp.count) / fps));
    else frames.push(frame);
    send({ type: 'progress', share: ((webp?.count ?? frames.length) / count) * (webp ? 1 : 0.6) });
  }
  if (!frames.length && !webp?.count) throw new Error('No frames could be read from this video.');
  const bytes = webp ? webp.finish(s.loops) : encodeGif(frames, size.w, size.h, { colors: s.colors, dither: s.dither, loops: s.loops }, (done) => send({ type: 'progress', share: 0.6 + done * 0.4 }));
  send({ type: 'chunk', attempt: 0, position: 0, bytes });
  return { width: size.w, height: size.h, to, value: 0, attempt: 0, fits: true, kept: false, lowered: false, soundLost: false };
}

self.onmessage = async ({ data }: MessageEvent<ToVideoWorker>) => {
  if ('answer' in data) {
    reads.get(data.answer)?.(new Uint8Array(data.bytes));
    reads.delete(data.answer);
    return;
  }
  const { job, sizes } = data, [size] = sizes;
  try {
    const result = job.type === 'shake' ? await shake(size) : job.type === 'scenes' ? await scenes(size, job.sensitivity) : job.type === 'quiet' ? await quietSpans(job.file, job.threshold, job.pause, (share) => send({ type: 'progress', share })) : job.type === 'slides' ? await slides(job) : job.type === 'sound' ? await soundSeconds(job.file) : job.type === 'open' ? await open(job, size) : job.type === 'frame' ? await frame(job, size) : job.type === 'frames' ? (await frames(job, size), null) : job.type === 'convert' ? await convert(job, size) : job.type === 'join' ? await join(job, sizes) : (await thumbs(job, size), null);
    send({ type: 'done', result }, result instanceof ImageBitmap ? [result] : result && typeof result === 'object' && 'poster' in result ? [result.poster] : []);
  } catch (e) { send({ type: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
