import type { Output } from './files';
import { noEdits, type Edits, type Resize } from './geometry';

export interface Adjust { brightness: number; contrast: number; saturation: number; warmth: number; hue: number }
export type Look = 'none' | 'grayscale' | 'sepia' | 'invert' | 'threshold' | 'dither' | 'posterize';
export interface Effects { look: Look; level: number; blur: number; sharpen: number; pixelate: number; noise: number; vignette: number }
export interface RemoveColor { on: boolean; color: string; tolerance: number; edgesOnly: boolean }
export interface Transparency { remove: RemoveColor; opacity: number; fill: string | null }
/** A covered area, in pixels of the original image, so it stays in place when the crop changes. */
export interface HideBox { id: number; x: number; y: number; w: number; h: number; style: 'solid' | 'pixelate' | 'blur'; color: string; strength: number }
/** x, y (centre) and size are fractions of the finished image, so text fits every image in a batch. */
export interface TextItem {
  id: number; text: string; x: number; y: number; size: number; color: string; opacity: number; angle: number;
  font: string; bold: boolean; outline: boolean; repeat: boolean;
}
/** Pixels of a picture placed on the image. Compared and written out by `id` alone, since the pixels never change. */
export class Picture {
  constructor(readonly id: string, readonly width: number, readonly height: number, readonly data: Uint8ClampedArray<ArrayBuffer>) {}
  toJSON() { return this.id; }
}
/** x, y (centre) and size (width) are fractions of the finished image. */
export interface Stamp { id: number; name: string; picture: Picture; x: number; y: number; size: number; opacity: number; angle: number; repeat: boolean }
/** `frame` is the one shown and saved as a still. Speed is a percentage. */
export interface Animation { frame: number; speed: number; reverse: boolean }
export interface Frame { padding: number; paddingColor: string | null; border: number; borderColor: string; radius: number }

/** Everything done to one image. Never changed in place: each edit makes a new object. */
export interface Doc {
  shape: Edits; resize: Resize; adjust: Adjust; effects: Effects; transparency: Transparency;
  hide: HideBox[]; text: TextItem[]; stamps: Stamp[]; frame: Frame; animation: Animation;
}
export interface Settings {
  format: 'same' | Output;
  mode: 'quality' | 'size';
  quality: number;
  lossless: boolean;
  colors: number;
  targetKB: number;
  shrink: boolean;
}

export const defaultDoc: Doc = {
  shape: noEdits,
  resize: { mode: 'none', value: 0 },
  adjust: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, hue: 0 },
  effects: { look: 'none', level: 50, blur: 0, sharpen: 0, pixelate: 0, noise: 0, vignette: 0 },
  transparency: { remove: { on: false, color: '#ffffff', tolerance: 12, edgesOnly: true }, opacity: 100, fill: null },
  hide: [],
  text: [],
  stamps: [],
  animation: { frame: 0, speed: 100, reverse: false },
  frame: { padding: 0, paddingColor: '#ffffff', border: 0, borderColor: '#000000', radius: 0 },
};
export const defaultSettings: Settings = {
  format: 'same', mode: 'quality', quality: 75, lossless: false, colors: 256, targetKB: 500, shrink: false,
};

export const isUntouched = (d: Doc) => JSON.stringify(d) === JSON.stringify(defaultDoc);
