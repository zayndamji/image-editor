/** How to cut an image: into a grid, into pieces of a size, or at places given in pixels. */
export interface Pieces { by: 'grid' | 'size' | 'cuts'; columns: number; rows: number; width: number; height: number; across: string; down: string }

const most = 400;
const grid = (size: number, n: number) => {
  const parts = Math.max(1, Math.min(n, size));
  return Array.from({ length: parts + 1 }, (_, i) => Math.round((i * size) / parts));
};
const sized = (size: number, piece: number) => {
  const step = Math.max(1, Math.round(piece) || size), out: number[] = [];
  for (let at = 0; at < size && out.length < most; at += step) out.push(at);
  return [...out, size];
};
const listed = (size: number, text: string) => {
  const cuts = text.split(/[\s,;]+/).map(Number).filter((v) => Number.isInteger(v) && v > 0 && v < size);
  return [0, ...[...new Set(cuts)].sort((a, b) => a - b).slice(0, most - 1), size];
};

/** Where the cuts fall across and down, from 0 to the full size. */
export function edges(p: Pieces, w: number, h: number): { x: number[]; y: number[] } {
  const x = p.by === 'grid' ? grid(w, p.columns) : p.by === 'size' ? sized(w, p.width) : listed(w, p.across);
  let y = p.by === 'grid' ? grid(h, p.rows) : p.by === 'size' ? sized(h, p.height) : listed(h, p.down);
  const rows = Math.max(1, Math.floor(most / (x.length - 1)));
  if (y.length - 1 > rows) y = y.slice(0, rows + 1);
  return { x, y };
}
