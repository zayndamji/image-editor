import type { HideBox } from './doc';
import type { Rect } from './geometry';

type Point = [number, number];

/** The line around a covered area, as points in the original's pixels. */
export function outline(b: HideBox): Point[] {
  if (b.shape === 'free' && b.points) return b.points;
  if (b.shape !== 'oval') return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  const round = (v: number) => Math.round(v * 100) / 100;
  return Array.from({ length: 64 }, (_, i): Point => {
    const a = (i / 64) * Math.PI * 2;
    return [round(b.x + (b.w / 2) * (1 + Math.cos(a))), round(b.y + (b.h / 2) * (1 + Math.sin(a)))];
  });
}

export function boundsOf(points: Point[]): Rect {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The area moved or stretched into a new box, taking a freehand line with it. */
export function reshape(b: HideBox, to: Rect): HideBox {
  if (!b.points) return { ...b, ...to };
  const kx = to.w / Math.max(1e-6, b.w), ky = to.h / Math.max(1e-6, b.h);
  return { ...b, ...to, points: b.points.map(([x, y]): Point => [to.x + (x - b.x) * kx, to.y + (y - b.y) * ky]) };
}
