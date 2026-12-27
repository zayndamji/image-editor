import type { Area } from './area';
import type { Doc } from './doc';
import { withPerspective, type Corners } from './warp';

type Size = { w: number; h: number };
type Point = [number, number];

/**
 * Edits made on one photo and applied to another of a different size. What was drawn on the photo is in its own pixels,
 * so everything that is new since `before` is moved to the same place on the other one. The rest stays as it is.
 */
export function movePlaces(before: Doc, after: Doc, from: Size, to: Size): Doc {
  if (from.w === to.w && from.h === to.h) return after;
  const kx = to.w / from.w, ky = to.h / from.h;
  const point = ([x, y]: Point): Point => [x * kx, y * ky];
  const box = <T extends { x: number; y: number; w: number; h: number; points?: Point[] }>(b: T): T => ({ ...b, x: b.x * kx, y: b.y * ky, w: b.w * kx, h: b.h * ky, ...(b.points && { points: b.points.map(point) }) });
  const area = (a: Area | null) => a && { ...box(a), ...(a.at && { at: point(a.at) }) };
  /** Only those that weren't there before, exactly as they are. */
  const added = <T>(was: T[], now: T[], move: (item: T) => T) => (was === now ? now : now.map((item) => (was.includes(item) ? item : move(item))));
  const moved: Doc = {
    ...after,
    hide: added(before.hide, after.hide, box),
    marks: added(before.marks, after.marks, (m) => ({ ...m, points: m.points.map(point) })),
    retouch: added(before.retouch, after.retouch, (s) => ({ ...s, points: s.points.map(point), dx: s.dx * kx, dy: s.dy * ky })),
    area: after.area === before.area ? after.area : area(after.area),
    bokeh: after.bokeh.keep === before.bokeh.keep ? after.bokeh : { ...after.bokeh, keep: area(after.bokeh.keep) },
  };
  const p = after.perspective;
  if (!p || JSON.stringify(p.corners) === JSON.stringify(before.perspective?.corners)) return moved;
  return { ...moved, ...withPerspective({ perspective: before.perspective, shape: before.shape }, p.corners.map(point) as Corners, p.only, to.w, to.h) };
}

/** Where to put a new thing so it doesn't cover one already there, stepping down and across. Fractions of the picture. */
export function beside(taken: { x: number; y: number }[], x: number, y: number) {
  const on = (a: number, b: number) => taken.some((t) => Math.abs(t.x - a) < 0.04 && Math.abs(t.y - b) < 0.04);
  const down = y > 0.7 ? -0.08 : 0.08;
  let at = { x, y };
  for (let i = 1; i <= 10 && on(at.x, at.y); i++) at = { x: x + 0.08 * (((i + 4) % 10) - 4), y: y + down * (((i + 4) % 10) - 4) };
  return at;
}
