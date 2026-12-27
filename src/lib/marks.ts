import type { Mark } from './doc';
import { apply, type Matrix } from './geometry';

type Point = [number, number];
const n = (v: number) => String(Math.round(v * 100) / 100), at = (p: Point) => `${n(p[0])} ${n(p[1])}`;
const polygon = (points: Point[]) => `M${points.map(at).join('L')}Z`;

/** A curve through the middles of the steps, which takes the shake out of a hand-drawn line. */
function smooth(p: Point[]) {
  if (p.length === 1) return `M${at(p[0])}L${n(p[0][0] + 0.01)} ${n(p[0][1])}`;
  let d = `M${at(p[0])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${at(p[i])} ${at([(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2])}`;
  return `${d}L${at(p[p.length - 1])}`;
}

/**
 * How to draw a mark, as SVG paths that the screen and the saved file both use: `line` is stroked at `width`, and
 * `solid` is filled. `m` turns the original's pixels into those of the picture being drawn, and w and h are the
 * original's size.
 */
export function markPath(mark: Mark, m: Matrix, w: number, h: number): { line: string; solid: string; width: number } {
  const width = (mark.size / 100) * Math.min(w, h) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const place = ([x, y]: Point): Point => { const p = apply(m, x, y); return [p.x, p.y]; };
  const [a, b = a] = mark.points, points = mark.points.map(place);
  if (mark.kind === 'step') {
    const [x, y] = points[0], r = width * 3, k = r * 0.5523;
    const p = (a: number, b: number) => at([x + a, y + b]);
    return { line: '', solid: `M${p(r, 0)}C${p(r, k)} ${p(k, r)} ${p(0, r)}C${p(-k, r)} ${p(-r, k)} ${p(-r, 0)}C${p(-r, -k)} ${p(-k, -r)} ${p(0, -r)}C${p(k, -r)} ${p(r, -k)} ${p(r, 0)}Z`, width };
  }
  if (mark.kind === 'pen' || mark.kind === 'highlighter') return { line: smooth(points), solid: '', width };
  if (mark.kind === 'box' || mark.kind === 'oval') {
    let d: string;
    if (mark.kind === 'box') d = polygon([a, [b[0], a[1]], b, [a[0], b[1]]].map((p) => place(p as Point)));
    else {
      // Four curves, which stay an exact oval when the picture is turned or stretched.
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2, k = 0.5523;
      const p = (u: number, v: number) => at(place([x + u * rx, y + v * ry]));
      d = `M${p(1, 0)}C${p(1, k)} ${p(k, 1)} ${p(0, 1)}C${p(-k, 1)} ${p(-1, k)} ${p(-1, 0)}C${p(-1, -k)} ${p(-k, -1)} ${p(0, -1)}C${p(k, -1)} ${p(1, -k)} ${p(1, 0)}Z`;
    }
    return mark.fill ? { line: '', solid: d, width } : { line: d, solid: '', width };
  }
  const [from, to] = [points[0], points[1] ?? points[0]], length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (mark.kind === 'line' || length < 0.01) return { line: smooth([from, to]), solid: '', width };
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length], head = Math.min(width * 4.5, length * 0.7), side = head * 0.42;
  const back: Point = [to[0] - ux * head, to[1] - uy * head], neck: Point = [to[0] - ux * head * 0.7, to[1] - uy * head * 0.7];
  return { line: `M${at(from)}L${at(neck)}`, solid: polygon([to, [back[0] - uy * side, back[1] + ux * side], [back[0] + uy * side, back[1] - ux * side]]), width: Math.min(width, side * 1.2) };
}

export const moveMark = (mark: Mark, x: number, y: number): Mark => ({ ...mark, points: mark.points.map((p): Point => [p[0] + x, p[1] + y]) });
/** Moves one end of a line, or one corner of a box or oval. */
export const setCorner = (mark: Mark, corner: number, x: number, y: number): Mark => ({ ...mark, points: mark.points.map((p, i): Point => (i === corner ? [x, y] : p)) });
export const hasCorners = (mark: Mark) => mark.kind !== 'pen' && mark.kind !== 'highlighter' && mark.kind !== 'step';
