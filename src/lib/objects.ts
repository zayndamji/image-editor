import type { Doc, HideBox, Mark, Stamp, TextItem } from './doc';
import { apply, invert, type Matrix } from './geometry';
import { moveMark } from './marks';
import { reshape } from './outline';

// The things put on a picture: texts, pictures on top, drawn marks and covered areas. Each kind is named by its tool.

export type Kind = 'text' | 'picture' | 'draw' | 'hide';
export type Thing = TextItem | Stamp | Mark | HideBox;
/** The finished image's size, and the matrix from the original's pixels to its pixels. */
export interface Frame { out: { w: number; h: number }; toImage: Matrix }
type Point = [number, number];

const list = { text: 'text', picture: 'stamps', draw: 'marks', hide: 'hide' } as const;
export const things = (d: Doc, kind: Kind): Thing[] => d[list[kind]];
export const findObject = (d: Doc, kind: Kind, id: number) => things(d, kind).find((t) => t.id === id);
const put = (d: Doc, kind: Kind, next: Thing[]): Doc => ({ ...d, [list[kind]]: next });
export const changeObject = (d: Doc, kind: Kind, id: number, change: (t: Thing) => Thing) => put(d, kind, things(d, kind).map((t) => (t.id === id ? change(t) : t)));
export const removeObject = (d: Doc, kind: Kind, id: number) => put(d, kind, things(d, kind).filter((t) => t.id !== id));

const within = (v: number) => Math.min(1, Math.max(0, v));
/** A thing moved by pixels of the finished image. */
export function shifted(t: Thing, kind: Kind, dx: number, dy: number, { out, toImage }: Frame): Thing {
  if (kind === 'text' || kind === 'picture') { const p = t as TextItem | Stamp; return { ...p, x: within(p.x + dx / out.w), y: within(p.y + dy / out.h) }; }
  const back = invert(toImage), a = apply(back, 0, 0), b = apply(back, dx, dy), x = b.x - a.x, y = b.y - a.y;
  if (kind === 'draw') return moveMark(t as Mark, x, y);
  const h = t as HideBox;
  return reshape(h, { x: h.x + x, y: h.y + y, w: h.w, h: h.h });
}
export const moveObject = (d: Doc, kind: Kind, id: number, dx: number, dy: number, frame: Frame) => changeObject(d, kind, id, (t) => shifted(t, kind, dx, dy, frame));

/** Another like it on top, moved along so that both show. */
export function copyObject(d: Doc, kind: Kind, id: number, newId: number, dx: number, dy: number, frame: Frame): Doc {
  const from = findObject(d, kind, id);
  if (!from) return d;
  const n = 'n' in from && from.n !== undefined ? { n: Math.max(...d.marks.map((m) => m.n ?? 0)) + 1 } : {};
  return put(d, kind, [...things(d, kind), { ...shifted(from, kind, dx, dy, frame), ...n, id: newId }]);
}

const marks: Record<Mark['kind'], string> = { pen: 'Pen drawing', highlighter: 'Highlighter drawing', arrow: 'Arrow', line: 'Line', box: 'Box', oval: 'Oval', step: 'Step' };
/** What it is called, for the keyboard and screen readers. */
export function nameObject(d: Doc, kind: Kind, id: number): string {
  const t = findObject(d, kind, id);
  if (!t) return '';
  if (kind === 'text') return `Text “${(t as TextItem).text.replace(/\s+/g, ' ').trim().slice(0, 40)}”`;
  if (kind === 'picture') return `Picture ${(t as Stamp).name}`;
  if (kind === 'hide') return `Covered area ${things(d, kind).indexOf(t) + 1}`;
  const m = t as Mark;
  return m.kind === 'step' ? `Step ${m.n}` : marks[m.kind];
}

const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** A size after a corner is dragged from `from` to `to`, with the middle staying put. */
export function resized(size: number, middle: Point, from: Point, to: Point, min: number, max: number): number {
  const was = far(middle, from);
  return was ? Math.min(max, Math.max(min, Math.round((size * far(middle, to) * 10) / was) / 10)) : size;
}
/** The angle of a thing whose handle, above it, is dragged to a point. In degrees, above -180 and up to 180. */
export function turned(middle: Point, to: Point, snap = false): number {
  const step = snap ? 15 : 1, a = Math.round(((Math.atan2(to[1] - middle[1], to[0] - middle[0]) * 180) / Math.PI + 90) / step) * step;
  return ((((a + 179) % 360) + 360) % 360) - 179;
}
/** A place as a share of the image, pulled to the middle when close. */
export function snapMiddle(v: number) {
  const snapped = Math.abs(v - 0.5) < 0.012;
  return { v: snapped ? 0.5 : within(v), snapped };
}
