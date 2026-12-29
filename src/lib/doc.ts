import type { Area } from './area';
import { noChoice, type Choice } from './exif';
import { noDistort, type Distort, type Perspective } from './warp';
import type { Output } from './files';
import type { Stroke } from './retouch';
import type { Layer } from './mix';
import { defaultVideoSettings, noClip, type Clip, type VideoSettings } from './video';
import { noEdits, type Edits, type Resize } from './geometry';
import type { ShakePath } from './steady';
import { noSubtitles, type Subtitles } from './subtitles';
import { noUpscale, type Upscale } from './upscale';

export interface Adjust {
  brightness: number; contrast: number; saturation: number; warmth: number; hue: number; highlights: number; shadows: number;
  exposure: number; vibrance: number; tint: number; whites: number; blacks: number;
}
/** Points of a curve from 0 to 255: how bright a value was, and how bright it becomes. In order, at least two. */
export type Curve = [number, number][];
export interface Curves { all: Curve; red: Curve; green: Curve; blue: Curve }
export const straight: Curve = [[0, 0], [255, 255]];
export type Look = 'none' | 'grayscale' | 'sepia' | 'invert' | 'threshold' | 'dither' | 'posterize' | 'duotone' | 'solarize' | 'halftone' | 'glitch' | 'emboss' | 'edges';
/** The two colors of a duotone. */
export interface Duo { dark: string; light: string }
export interface Effects extends Duo {
  look: Look; level: number; blur: number; sharpen: number; pixelate: number; noise: number; vignette: number; glow: number;
  /** A filter from presets.ts, and how strongly it is applied. */
  preset: string; strength: number;
}
export interface RemoveColor { on: boolean; color: string; tolerance: number; edgesOnly: boolean; more?: string[]; soft?: number }
export interface Transparency {
  remove: RemoveColor; opacity: number; fill: string | null;
  /** With a second color, the fill is a gradient from top to bottom, or from left to right. */
  fillTo?: string | null; across?: boolean;
  /** Covers the clear areas in place of the color. */
  backdrop?: Picture | null;
}
/** One color swapped for another, keeping lighter and darker shades of it. */
export interface Recolor { on: boolean; from: string; to: string; tolerance: number }
/** A blur along a line, or around a point given as fractions of the picture. Amount is 0 to 100, angle in degrees. Photos only. */
export interface Smear { kind: 'none' | 'motion' | 'spin' | 'zoom'; amount: number; angle: number; x: number; y: number }
/** Blurs what lies around `keep`. Photos only. */
export interface Bokeh { amount: number; keep: Area | null }
/** When something shows in a video, in seconds of the original. Without these, always. Photos ignore it. */
export interface Timed { from?: number; to?: number }
/** `time` is null for a photo. */
export const showsAt = ({ from = 0, to = Infinity }: Timed, time: number | null) => time === null || (time >= from - 0.001 && time < to - 0.001);
/** A covered area, in pixels of the original image, so it stays in place when the crop changes. */
export interface HideBox extends Timed { id: number; x: number; y: number; w: number; h: number; style: 'solid' | 'pixelate' | 'blur'; color: string; strength: number;
  /** A box unless said otherwise. A freehand area has `points`, and x, y, w and h are the box around them. */
  shape?: 'rect' | 'oval' | 'free'; points?: [number, number][] }
/** x, y (centre) and size are fractions of the finished image, so text fits every image in a batch. */
export interface TextItem extends Timed {
  id: number; text: string; x: number; y: number; size: number; color: string; opacity: number; angle: number;
  font: string; bold: boolean; outline: boolean; repeat: boolean;
  italic?: boolean; align?: 'left' | 'center' | 'right';
  /** Percentages of the size: between letters, and from line to line. */
  spacing?: number; lineHeight?: number;
  /** Null or missing picks black or white to suit the text. */
  outlineColor?: string | null;
  /** A box behind the text, or none. */
  background?: string | null;
  shadow?: boolean;
  /** From -100 to 100: a smile to an arch. */
  curve?: number;
  /** Gives the box behind the text a tail, like a speech bubble. */
  bubble?: boolean;
  /** The person's own font file. */
  face?: FontFile | null;
}
/**
 * Something drawn by hand. Points are in pixels of the original, so it stays where it was drawn when the crop
 * changes. All but pen and highlighter have two: the ends, or opposite corners. `size` is a percentage of the
 * original's shorter side.
 */
export interface Mark extends Timed { id: number; kind: 'pen' | 'highlighter' | 'arrow' | 'line' | 'box' | 'oval' | 'step'; points: [number, number][]; color: string; size: number; fill: boolean;
  /** The number on a step marker. */
  n?: number }
/** Pixels of a picture placed on the image. Compared and written out by `id` alone, since the pixels never change. */
export class Picture {
  constructor(readonly id: string, readonly width: number, readonly height: number, readonly data: Uint8ClampedArray<ArrayBuffer>) {}
  toJSON() { return this.id; }
}
/** A font file the person chose, only for as long as the page is open. Compared and written out by `family` alone. */
export class FontFile {
  constructor(readonly family: string, readonly name: string, readonly data: ArrayBuffer) {}
  toJSON() { return this.family; }
}
/** A sound file laid under a video. Compared and written out by `id` alone, like a picture. */
export class SoundFile {
  constructor(readonly id: string, readonly name: string, readonly seconds: number, readonly file: Blob) {}
  toJSON() { return this.id; }
}
/** Takes shaking out of a video. Both numbers are percentages. */
export interface Steady { path: ShakePath; strength: number; most: number }
/** `at` is in seconds of the finished video, so that music plays on across cuts. */
export interface Music extends Layer { id: number; sound: SoundFile }
/** x, y (centre) and size (width) are fractions of the finished image. */
export interface Stamp extends Timed { id: number; name: string; picture: Picture; x: number; y: number; size: number; opacity: number; angle: number; repeat: boolean }
/** `frame` is the one shown and saved as a still. Speed is a percentage. */
export interface Animation {
  frame: number; speed: number; reverse: boolean;
  /** The frames to play in place of the file's own, or null for those. */
  frames?: FrameRef[] | null;
  /** How many times it plays, or 0 for without end. Missing keeps what the file says. */
  loops?: number;
  /** Frames that look like the one before are joined to it. */
  unique?: boolean;
}
/** One frame: a frame of the file by its number, or an added picture. `delay` in ms replaces its own time. */
export interface FrameRef { at: number | Picture; delay?: number }
export interface Frame {
  padding: number; paddingColor: string | null; border: number; borderColor: string; radius: number;
  /** Border widths from the top, clockwise, in place of `border`. */
  sides?: [number, number, number, number] | null;
  /** Corner radii from the top left, clockwise, in place of `radius`. */
  corners?: [number, number, number, number] | null;
  /** How strong a shadow falls onto the space around, from 0 to 100. */
  shadow?: number;
}

/** Everything done to one image. Never changed in place: each edit makes a new object. */
export interface Doc {
  shape: Edits; upscale: Upscale; resize: Resize; adjust: Adjust; curves: Curves; effects: Effects; transparency: Transparency; recolor: Recolor;
  hide: HideBox[]; marks: Mark[]; text: TextItem[]; stamps: Stamp[]; frame: Frame; animation: Animation;
  /** For photos only: color, looks, blur and sharpen change only this part. Null changes all of it. */
  area: Area | null;
  smear: Smear; bokeh: Bokeh;
  /** How strongly noise is taken out, from 0 to 100. Photos only. */
  denoise: number;
  /** Both change the source before anything else. Photos only. */
  perspective: Perspective | null; distort: Distort;
  /** Brush strokes on the source, after perspective and distortion. Photos only. */
  retouch: Stroke[];
  /** For videos only. */
  clip: Clip; subtitles: Subtitles; music: Music[]; steady: Steady | null;
  /** For photos only: the details kept or written into the saved file. By default all are removed. */
  meta: Choice;
}
export interface Settings {
  format: 'same' | Output;
  /** Whether Convert was used, so that `format` counts, or `video.format` for a video. */
  convert?: boolean;
  /** Whether Compress was used, so that quality and size count. */
  smaller?: boolean;
  mode: 'quality' | 'size';
  quality: number;
  lossless: boolean;
  colors: number;
  targetKB: number;
  shrink: boolean;
  /** Lower the quality when a file would come out larger than the original. */
  neverLarger: boolean;
  video: VideoSettings;
  /** The pictures inside an .ico file. */
  icoSizes?: number[];
  /** Save only the chosen frame of an animation, in formats that could hold all of them. */
  still?: boolean;
}

export const defaultDoc: Doc = {
  shape: noEdits,
  upscale: noUpscale,
  resize: { mode: 'none', value: 0 },
  adjust: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, hue: 0, highlights: 0, shadows: 0, exposure: 0, vibrance: 0, tint: 0, whites: 0, blacks: 0 },
  curves: { all: straight, red: straight, green: straight, blue: straight },
  effects: { look: 'none', level: 50, blur: 0, sharpen: 0, pixelate: 0, noise: 0, vignette: 0, glow: 0, preset: 'none', strength: 100, dark: '#1b1f5e', light: '#ffd9a0' },
  transparency: { remove: { on: false, color: '#ffffff', tolerance: 12, edgesOnly: true }, opacity: 100, fill: null },
  recolor: { on: false, from: '#ff0000', to: '#0000ff', tolerance: 20 },
  area: null,
  smear: { kind: 'none', amount: 30, angle: 0, x: 0.5, y: 0.5 },
  bokeh: { amount: 0, keep: null },
  denoise: 0,
  perspective: null,
  distort: noDistort,
  retouch: [],
  hide: [],
  marks: [],
  text: [],
  stamps: [],
  animation: { frame: 0, speed: 100, reverse: false },
  frame: { padding: 0, paddingColor: '#ffffff', border: 0, borderColor: '#000000', radius: 0 },
  clip: noClip,
  subtitles: noSubtitles,
  music: [],
  steady: null,
  meta: noChoice,
};
/**
 * Ready-made setups. Each quality is the lowest that kept all 20 test photos at about 70 (never under 68) on
 * SSIMULACRA 2, a score of how close a picture looks to the original where 70 is high quality.
 */
export const setups = [
  { format: 'avif', name: 'AVIF', quality: 72, note: 'Smallest files. Opens in current browsers and phones, but not in some older apps.' },
  { format: 'webp', name: 'WebP', quality: 85, note: 'Works in all browsers and keeps transparency.' },
  { format: 'jpeg', name: 'JPG', quality: 78, note: 'Opens everywhere. Best for email and older apps.' },
] as const;
/** Whether a file made with `made` is still what the options ask for. Photos and videos each have their own options. */
export const sameAsked = (made: Settings, now: Settings, video: boolean) => {
  const asked = (s: Settings) => JSON.stringify(video ? [s.video, s.neverLarger, s.convert, s.smaller] : { ...s, video: null });
  return asked(made) === asked(now);
};
/** Options saved before Compress and Convert were two tools hold both. */
export const converts = (s: Settings, video = false) => s.convert ?? (video || s.format !== 'same');
export const shrinks = (s: Settings) => s.smaller ?? true;
export const goodQuality = (format: Settings['format']) => setups.find((s) => s.format === format)?.quality ?? 80;

export const defaultSettings: Settings = {
  format: 'avif', mode: 'quality', quality: 72, lossless: false, colors: 256, targetKB: 500, shrink: false, neverLarger: true, video: defaultVideoSettings,
};

const differs = (d: Doc, ...parts: (keyof Doc)[]) => parts.some((p) => JSON.stringify(d[p]) !== JSON.stringify(defaultDoc[p]));
/** Whether something has to be drawn on each frame of a video, or its colors changed. */
export const paints = (d: Doc) => d.steady !== null || (d.resize.mode === 'exact' && d.resize.fit === 'contain' && d.resize.back === 'blur') || d.hide.length + d.marks.length + d.text.length + d.stamps.length > 0 || (d.subtitles.burn && d.subtitles.cues.length > 0) || differs(d, 'adjust', 'curves', 'effects', 'transparency', 'frame');
/** Whether the edits change the picture of a video in any way, so that it can't be copied as it is. */
export const repaints = (d: Doc) => paints(d) || differs(d, 'shape', 'resize');
export const isUntouched = (d: Doc) => JSON.stringify(d) === JSON.stringify(defaultDoc);
/** Whether the picture stays as it is, though the details written with it may not. */
export const samePixels = (d: Doc) => isUntouched({ ...d, meta: noChoice });
