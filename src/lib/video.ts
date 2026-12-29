import type { VideoFormat } from './files';
import type { VideoPart } from './parts';

export interface VideoInfo {
  duration: number; fps: number;
  /** Bits per second of the whole file. */
  bitrate: number;
  codec: string; sound: string | null; hdr: 'hlg' | 'pq' | null;
  /** What to undo in HDR frames: how the browser shows a grey ramp in the same format, from 0 to 255. */
  ramp: number[] | null;
  kind: VideoFormat;
}
/** Which part of a video is kept, in seconds. `fast` copies the picture as it is, so it can only cut at certain frames. */
export interface Clip { start: number; end: number | null; mute: boolean; fast: boolean; /** A percentage. */ speed: number; /** Louder or quieter, in dB. */ volume: number; /** Where it is split, and which parts are left out. */ parts: VideoPart[];
  direction: 'forwards' | 'backwards' | 'both'; /** How many times it plays. */ times: number;
  /** Frames that stand still: when, in seconds of the original, and for how long. */
  holds: { at: number; seconds: number }[];
  /** Seconds at each end of the result that fade from and to black. */
  fadeIn: number; fadeOut: number;
}
export interface VideoSettings {
  /** `av1` and `smallest` are a WebM too, with a newer kind of picture. `smallest` is made by our own slow encoder. */
  format: 'webm' | 'av1' | 'smallest' | 'mp4' | 'mov' | 'mkv' | 'gif' | 'webp';
  /** `copy` only changes the kind of file, and keeps picture and sound as they are. */
  mode: 'quality' | 'size' | 'copy'; quality: number; targetMB: number;
  /** Make the picture smaller when the bitrate would be too low for it. */
  shrink: boolean;
  /** Frames a second at most, and bits a second for sound. Null leaves both to the quality. */
  rate: number | null; soundRate: number | null;
  /** For GIF and animated WebP. The last three are for GIF only, apart from `loops`. */
  fps: number; width: number; colors: number; dither: boolean; loops: number;
}

export const noClip: Clip = { start: 0, end: null, mute: false, fast: false, speed: 100, volume: 0, parts: [], direction: 'forwards', times: 1, holds: [], fadeIn: 0, fadeOut: 0 };
export const videoSetups = [
  { name: 'Small', quality: 40, note: 'For messages and email. Fine detail gets softer.' },
  { name: 'Balanced', quality: 55, note: 'Looks close to the original in most videos.' },
  { name: 'High', quality: 75, note: 'For keeping, or for editing again later.' },
] as const;
export const defaultVideoSettings: VideoSettings = { format: 'webm', mode: 'quality', quality: 55, targetMB: 10, shrink: true, rate: null, soundRate: null, fps: 12, width: 480, colors: 256, dither: true, loops: 0 };

const least = 0.1;
export function clipRange(c: Clip, duration: number) {
  const start = Math.min(Math.max(0, c.start), Math.max(0, duration - least));
  const end = Math.min(duration, Math.max(start + least, c.end ?? duration));
  return { start, end, trimmed: start > 0 || end < duration };
}

/** The largest even size of a picture inside a box. */
export function containSize(p: { w: number; h: number }, box: { w: number; h: number }) {
  const k = Math.min(box.w / p.w, box.h / p.h);
  return evenSize({ w: Math.min(box.w, p.w * k + 1e-6), h: Math.min(box.h, p.h * k + 1e-6) });
}

/**
 * How coarsely VP9 and AV1 store a picture, from 0 to 255, for a quality from 1 to 100. The same value looks about the
 * same in every video, and a calm one needs fewer bits. Measured in Chrome on real 1080p clips: 184 gives VMAF 81 to
 * 84, 163 gives 87 to 91, and 135 gives 93 to 97.
 */
export const quantizerFor = (quality: number) => Math.round(Math.min(235, Math.max(90, 240 - 1.4 * quality)));
export const coarsest = 250;
/** The quantizer to try next for a file of `limit` bytes. A file halves about every 40 steps, until two tries tell more. */
export function nextQuantizer(tries: { q: number; size: number }[], limit: number): number {
  const last = tries.at(-1)!, before = tries.at(-2);
  let halves = 40;
  if (before && before.q !== last.q && before.size !== last.size) halves = Math.min(120, Math.max(20, (last.q - before.q) / Math.log2(before.size / last.size) || 40));
  return Math.min(coarsest, Math.max(40, Math.round(last.q + halves * Math.log2(last.size / (limit * 0.96)))));
}
/** Bits per second for sound: enough for the quality, and not much more than the original had. */
export function soundRateFor(quality: number, had: number | null) {
  const wanted = quality <= 45 ? 64_000 : quality <= 65 ? 96_000 : 128_000;
  return had ? Math.min(wanted, [48_000, 64_000, 96_000].find((r) => r >= had) ?? wanted) : wanted;
}

/**
 * WebM holds VP9, which needs about 40% fewer bits than the H.264 in an MP4 to look the same. Measured in Edge and
 * Chrome on real footage. AV1 needs another 11 to 18% less in Chrome. HEVC was larger and missing from Edge.
 */
export const formatShare = { webm: 0.6, av1: 0.5, smallest: 0.4, mp4: 1, mov: 1, mkv: 1 } as const;

/**
 * The setting of our own AV1 encoder (SVT-AV1, 1 to 63) that matches a quantizer of Chrome's. At 52, 46 and 37 the
 * mean VMAF over four real clips is within 3 points of Chrome at 184, 163 and 135, with 10 to 20% fewer bits in all.
 * Single clips differ by up to 10 points either way, because the two encoders share bits out differently.
 */
export const av1Crf = (quantizer: number) => Math.round(Math.min(63, Math.max(10, 46 + 0.3 * (quantizer - 163))));
/**
 * How hard the encoder works. Preset 6 makes files about 15% smaller than 8 and takes over twice as long, so only short
 * or small videos get it: this many pixels are 20 seconds of 720p, a few minutes' work.
 */
export const av1Preset = (width: number, height: number, frames: number) => (width * height * frames <= 6e8 ? 6 : 8);

/** How much of the original's data a quality may use: half for a low one, all of it for the highest. */
export const shareOfOriginal = (quality: number) => Math.min(1, 0.1 + quality / 100);
/**
 * Bits per second that make a video clearly smaller than its original. People press Compress to get a smaller file, so
 * one that is already small still shrinks, in step with the quality asked for.
 */
export function aimBelow(original: number, codec: string, format: keyof typeof formatShare, quality: number) {
  const had = ({ vp9: 0.6, hevc: 0.6, av1: 0.5 } as Record<string, number>)[codec] ?? 1;
  return Math.min(original, ((original * formatShare[format]) / had) * shareOfOriginal(quality));
}

/**
 * The most bits per second for a video that is only converted: half as many again as the original's, in what the new
 * format needs for the same look. More would only store the flaws of the original.
 */
export function roomToConvert(original: number, codec: string, format: keyof typeof formatShare) {
  const had = ({ vp9: 0.6, hevc: 0.6, av1: 0.5 } as Record<string, number>)[codec] ?? 1;
  return original * 1.5 * Math.max(1, formatShare[format] / had);
}

/** Bits per second for H.264. Larger pictures and higher frame rates need fewer bits for each pixel. */
export function videoBitrate(quality: number, w: number, h: number, fps: number) {
  const pixels = w * h, perPixel = 0.012 * Math.exp((quality / 100) * 3.2) * (2_073_600 / pixels) ** 0.15;
  return Math.round(pixels * perPixel * 30 * (Math.max(1, fps) / 30) ** 0.6);
}
/** Below this many bits per pixel, a smaller picture looks better than a blocky one. */
export const poorest = 0.025;

/** Browsers miss the bitrate they are asked for, so the next try is scaled by how far the last one missed. */
export const nextBitrate = (used: number, size: number, limit: number) => Math.round(used * Math.min(2, Math.max(0.2, (limit * 0.97) / size)));

const even = (v: number) => Math.max(2, Math.floor(v / 2) * 2);
export const evenSize = ({ w, h }: { w: number; h: number }) => ({ w: even(w), h: even(h) });

export function timeText(t: number) {
  const tenths = Math.floor(Math.max(0, t) * 10 + 1e-6), s = Math.floor(tenths / 10), m = Math.floor(s / 60), h = Math.floor(m / 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${h ? `${h}:${two(m % 60)}` : m}:${two(s % 60)}.${tenths % 10}`;
}
/** Seconds from "1:02:05.5", "2:05" or "7.5", or null. */
export function readTime(text: string): number | null {
  if (!/^\s*(\d+:){0,2}\d+(\.\d*)?\s*$/.test(text)) return null;
  return text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}
/** Roughly, because the speed changes with what is in the picture. */
export const timeLeftText = (seconds: number) =>
  seconds < 60 ? 'under a minute left' : seconds < 5400 ? `about ${Math.round(seconds / 60)} min left` : `about ${Math.round(seconds / 3600)} hours left`;
export const rateText = (bits: number) => (bits >= 1e6 ? `${(bits / 1e6).toFixed(bits >= 1e7 ? 0 : 1)} Mbps` : `${Math.round(bits / 1e3)} kbps`);
