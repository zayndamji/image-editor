/**
 * Where things go on a page. A page is stored in its own coordinates, from the bottom left, and may be shown turned.
 * "Shown" coordinates are in points from the top left of the page as seen.
 */
export type Box = readonly [number, number, number, number];

export function shownSize([x0, y0, x1, y1]: Box, turn: number): [number, number] {
  return turn % 180 ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0];
}
export function toUser([x0, y0, x1, y1]: Box, turn: number, u: number, v: number): [number, number] {
  return turn === 90 ? [x0 + v, y0 + u] : turn === 180 ? [x1 - u, y0 + v] : turn === 270 ? [x1 - v, y1 - u] : [x0 + u, y1 - v];
}
export function toShown([x0, y0, x1, y1]: Box, turn: number, x: number, y: number): [number, number] {
  return turn === 90 ? [y - y0, x - x0] : turn === 180 ? [x1 - x, y - y0] : turn === 270 ? [y1 - y, x1 - x] : [x - x0, y1 - y];
}
/** Moves a stored point by a distance measured in the stored page's own axes, turned by `turn`. */
export function offset(x: number, y: number, turn: number, right: number, up: number): [number, number] {
  const a = turn * Math.PI / 180, cos = Math.round(Math.cos(a)), sin = Math.round(Math.sin(a));
  return [x + right * cos - up * sin, y + right * sin + up * cos];
}

export type Mark = { id: number; page: number } & (
  /** `x` and `y` are where the first line starts. `turn` is how the page was shown when it was added, so it stood upright then. */
  | { kind: 'text'; x: number; y: number; turn: number; text: string; size: number; color: string }
  | { kind: 'draw'; points: number[]; width: number; color: string }
  /** `x` and `y` are the middle of the picture, a PNG or JPG. */
  | { kind: 'picture'; x: number; y: number; w: number; h: number; turn: number; bytes: Uint8Array });

export type Position = 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left';
export type NumberFormat = 'n' | 'n-of' | 'page-n' | 'page-n-of';
export interface Numbers { position: Position; format: NumberFormat; start: number; size: number; margin: number }
export interface Watermark { text: string; size: number; opacity: number; angle: number; color: string }

export function numberText(format: NumberFormat, n: number, total: number): string {
  return { n: `${n}`, 'n-of': `${n} / ${total}`, 'page-n': `Page ${n}`, 'page-n-of': `Page ${n} of ${total}` }[format];
}
/** Where the text of a page number starts, on its baseline, in shown coordinates. */
export function numberPlace(position: Position, [w, h]: [number, number], textWidth: number, size: number, margin: number): [number, number] {
  const [edge, side] = position.split('-');
  return [side === 'left' ? margin : side === 'right' ? w - margin - textWidth : (w - textWidth) / 2, edge === 'top' ? margin + size : h - margin];
}

/** Whether the fonts every PDF reader has built in can write this text. */
export function isWinAnsi(text: string): boolean {
  return /^[\n\r\t\x20-\x7e\xa0-\xffŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™]*$/.test(text);
}

/** The watermark's size, made smaller when the text would run off the page. `widthAtSize` is the text's width at `size`. */
export function watermarkSize(size: number, widthAtSize: number, angle: number, [w, h]: [number, number]): number {
  const a = Math.abs(angle) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const across = widthAtSize * cos + size * sin, up = widthAtSize * sin + size * cos;
  return size * Math.min(1, 0.95 * w / across, 0.95 * h / up);
}
