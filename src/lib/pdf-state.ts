import type { Mark, Numbers, Watermark } from './pdf-marks';

/** The edits to one PDF. A state is replaced and never changed, so undo keeps the old ones. */
export type Turn = 0 | 90 | 180 | 270;
export interface PageRef {
  /** Stays with the page when it moves. */
  id: number;
  /** Which opened file it comes from, and which page of it, from 0. */
  src: number; index: number;
  turn: Turn;
}
export type Level = 'light' | 'medium' | 'strong';
/** How small each level makes a picture: its longest side in pixels and its JPG quality. */
export const levels: Record<Level, { side: number; quality: number }> = { light: { side: 2400, quality: 0.85 }, medium: { side: 1600, quality: 0.7 }, strong: { side: 1000, quality: 0.55 } };
/** A box whose content is taken out of the file. In the page's own coordinates: left, bottom, right, top. */
export interface Cover { id: number; page: number; box: readonly [number, number, number, number] }
export interface Clean { metadata: boolean; attachments: boolean; scripts: boolean }
export interface FormField {
  name: string; type: 'text' | 'check' | 'radio' | 'choice';
  value: string | boolean; options: string[]; multiline: boolean; most?: number;
}
export interface PdfState {
  /** The password to open the saved file. Empty for none. Left out, a locked file keeps the one it had. */
  password?: string;
  /** Answers typed into form boxes, by "file number/box name". */
  values?: Record<string, string | boolean>;
  covers?: Cover[];
  clean?: Clean;
  pages: PageRef[];
  marks?: Mark[];
  numbers?: Numbers | null;
  watermark?: Watermark | null;
  compress?: Level | null;
}

export function firstState(count: number): PdfState {
  return { pages: Array.from({ length: count }, (_, index) => ({ id: index + 1, src: 0, index, turn: 0 as Turn })) };
}

/** Whether saving would give back the opened file of `count` pages. */
export function isUntouched(state: PdfState, count: number): boolean {
  return state.password === undefined && !Object.keys(state.values ?? {}).length && !state.covers?.length && !(state.clean && Object.values(state.clean).some(Boolean)) && !state.marks?.length && !state.numbers && !state.watermark && !state.compress && state.pages.length === count && state.pages.every((p, i) => p.src === 0 && p.index === i && !p.turn);
}
