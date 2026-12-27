import type { Turn } from './pdf-state';

/** How large to draw a page, in pixels per point, for a resolution in pixels per inch. Kept within what a canvas holds. */
export function pageScale(width: number, height: number, dpi: number, most = 4e7): number {
  return Math.min(dpi / 72, Math.sqrt(most / (width * height)), 16_000 / Math.max(width, height));
}

export const baseName = (name: string) => name.replace(/\.pdf$/i, '') || 'document';

/** The name of the picture of page `n`, padded so that the files sort in page order. */
export function pageName(name: string, n: number, total: number, extension: string): string {
  return `${baseName(name)}-page-${String(n).padStart(String(total).length, '0')}.${extension}`;
}

/** Moves the chosen pages, kept in their order, to stand before the page now at `to`. */
export function movePages<T extends { id: number }>(pages: T[], ids: Set<number>, to: number): T[] {
  const moving = pages.filter((p) => ids.has(p.id)), rest = pages.filter((p) => !ids.has(p.id));
  const at = pages.slice(0, to).filter((p) => !ids.has(p.id)).length;
  const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  return next.every((p, i) => p === pages[i]) ? pages : next;
}
/** Where to move to so the chosen pages step one place earlier or later. */
export function stepTarget(pages: { id: number }[], ids: Set<number>, step: -1 | 1): number {
  const first = pages.findIndex((p) => ids.has(p.id)), last = pages.findLastIndex((p) => ids.has(p.id));
  return step < 0 ? Math.max(0, first - 1) : Math.min(pages.length, last + 2);
}
export function turnPages<T extends { id: number; turn: Turn }>(pages: T[], ids: Set<number>, by: number): T[] {
  return pages.map((p) => (ids.has(p.id) ? { ...p, turn: ((((p.turn + by) % 360) + 360) % 360) as Turn } : p));
}
/** A PDF needs a page, so removing all of them does nothing. */
export function removePages<T extends { id: number }>(pages: T[], ids: Set<number>): T[] {
  const rest = pages.filter((p) => !ids.has(p.id));
  return rest.length && rest.length < pages.length ? rest : pages;
}

/** "1-3, 5" as groups of page numbers from 0, one group for each file to make. Null when it can't be read. */
export function parseRanges(text: string, count: number): number[][] | null {
  const groups = text.split(',').map((part) => {
    const found = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (!found) return null;
    const from = Number(found[1]), to = Number(found[2] ?? found[1]);
    if (from < 1 || to < 1 || from > count || to > count) return null;
    return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from - 1 + (to < from ? -i : i));
  });
  return groups.every((g) => g) ? (groups as number[][]) : null;
}
export function everyPages(count: number, each: number): number[][] {
  const size = Math.max(1, Math.floor(each) || 1);
  return Array.from({ length: Math.ceil(count / size) }, (_, g) => Array.from({ length: Math.min(size, count - g * size) }, (_, i) => g * size + i));
}
