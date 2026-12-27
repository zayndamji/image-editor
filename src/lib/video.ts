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
export interface Clip { start: number; end: number | null; mute: boolean; fast: boolean; /** A percentage. */ speed: number; /** Louder or quieter, in dB. */ volume: number; /** Where it is split, and which parts are left out. */ parts: VideoPart[] }
export interface VideoSettings {
  format: 'webm' | 'mp4' | 'gif'; mode: 'quality' | 'size'; quality: number; targetMB: number;
  /** Make the picture smaller when the bitrate would be too low for it. */
  shrink: boolean;
  /** For GIF only. */
  fps: number; width: number;
}

export const noClip: Clip = { start: 0, end: null, mute: false, fast: false, speed: 100, volume: 0, parts: [] };
export const videoSetups = [
  { name: 'Small', quality: 40, note: 'For messages and email. Fine detail gets softer.' },
  { name: 'Balanced', quality: 55, note: 'Looks close to the original in most videos.' },
  { name: 'High', quality: 75, note: 'For keeping, or for editing again later.' },
] as const;
export const defaultVideoSettings: VideoSettings = { format: 'webm', mode: 'quality', quality: 55, targetMB: 10, shrink: true, fps: 12, width: 480 };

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
 * WebM holds VP9, which needs about 40% fewer bits than the H.264 in an MP4 to look the same. Measured in Edge and
 * Chrome on real footage. AV1 was no smaller than VP9 there, and HEVC was larger and missing from Edge.
 */
export const formatShare = { webm: 0.6, mp4: 1 } as const;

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
export const rateText = (bits: number) => (bits >= 1e6 ? `${(bits / 1e6).toFixed(bits >= 1e7 ? 0 : 1)} Mbps` : `${Math.round(bits / 1e3)} kbps`);
