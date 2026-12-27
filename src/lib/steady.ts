// Steadies shaky video. It measures how the camera moved from each frame to the next by lining up small grey copies,
// smooths that path, and says how to shift each frame onto the smooth one. Classic image alignment (Lucas and Kanade's
// method, inverse compositional), made for shifts, turns and zooms of the whole picture. No browser needed.

/** A small grey picture, from 0 to 255. */
export interface Grey { w: number; h: number; data: Float32Array }
/** How one picture lies over another: moved by x and y as shares of its width, turned by `angle` (radians), and scaled. */
export interface Motion { x: number; y: number; angle: number; scale: number }
export const still: Motion = { x: 0, y: 0, angle: 0, scale: 1 };

function half({ w, h, data }: Grey): Grey {
  const W = w >> 1, H = h >> 1, out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; out[y * W + x] = (data[i] + data[i + 1] + data[i + w] + data[i + w + 1]) / 4; }
  return { w: W, h: H, data: out };
}
export function pyramid(g: Grey): Grey[] {
  const levels = [g];
  while (Math.min(levels.at(-1)!.w, levels.at(-1)!.h) >= 40 && levels.length < 4) levels.push(half(levels.at(-1)!));
  return levels;
}

/** Solves a small system of equations, or gives null when it has no clear answer. */
function solve(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
  const m = Float64Array.from({ length: n * (n + 1) }, (_, i) => (i % (n + 1) === n ? b[Math.floor(i / (n + 1))] : A[Math.floor(i / (n + 1)) * n + (i % (n + 1))]));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r * (n + 1) + c]) > Math.abs(m[p * (n + 1) + c])) p = r;
    if (Math.abs(m[p * (n + 1) + c]) < 1e-9) return null;
    for (let k = 0; k <= n; k++) [m[c * (n + 1) + k], m[p * (n + 1) + k]] = [m[p * (n + 1) + k], m[c * (n + 1) + k]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r * (n + 1) + c] / m[c * (n + 1) + c]; for (let k = c; k <= n; k++) m[r * (n + 1) + k] -= f * m[c * (n + 1) + k]; }
  }
  return Float64Array.from({ length: n }, (_, i) => m[i * (n + 1) + n] / m[i * (n + 1) + i]);
}

/**
 * How `next` moved against `before`, or null when they don't match, as at a cut. Things that move on their own differ
 * most from the common motion, so they count less.
 */
export function measure(before: Grey[], next: Grey[]): Motion | null {
  let a = 1, b = 0, tx = 0, ty = 0, left = Infinity; // x' = a x - b y + tx, y' = b x + a y + ty, from the middle, in widths
  for (let level = before.length - 1; level >= 0; level--) {
    const P = before[level], Q = next[level], { w, h } = P, cx = (w - 1) / 2, cy = (h - 1) / 2;
    const list: number[] = [], edge = 2, step = w > 200 ? 2 : 1;
    for (let y = edge; y < h - edge; y += step) for (let x = edge; x < w - edge; x += step) list.push(y * w + x);
    const J = new Float64Array(list.length * 4), diff = new Float64Array(list.length), slope = new Float64Array(list.length);
    list.forEach((i, n) => {
      const gx = ((P.data[i + 1] - P.data[i - 1]) / 2) * w, gy = ((P.data[i + w] - P.data[i - w]) / 2) * w, x = ((i % w) - cx) / w, y = (Math.floor(i / w) - cy) / w;
      J[n * 4] = gx * x + gy * y; J[n * 4 + 1] = gy * x - gx * y; J[n * 4 + 2] = gx; J[n * 4 + 3] = gy;
      slope[n] = Math.abs(gx) + Math.abs(gy);
    });
    // Flat areas match wherever they lie, so only pixels on edges tell how well the pictures fit.
    const steep = slope.reduce((s, v) => s + v, 0) / slope.length;
    for (let round = 0; round < 12; round++) {
      let used = 0;
      const sizes: number[] = [];
      list.forEach((i, n) => {
        const x = ((i % w) - cx) / w, y = (Math.floor(i / w) - cy) / w, u = (a * x - b * y + tx) * w + cx, v = (b * x + a * y + ty) * w + cy;
        if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) { diff[n] = NaN; return; }
        const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, k = y0 * w + x0;
        diff[n] = (Q.data[k] * (1 - fx) + Q.data[k + 1] * fx) * (1 - fy) + (Q.data[k + w] * (1 - fx) + Q.data[k + w + 1] * fx) * fy - P.data[i];
        used++;
        if (slope[n] >= steep) sizes.push(Math.abs(diff[n]));
      });
      if (used < list.length * 0.3) return null;
      sizes.sort((p, q) => p - q);
      left = sizes[sizes.length >> 1];
      const limit = round < 4 ? Math.max(40, left * 6) : Math.max(5, left * 4.5), // forgiving until the pictures nearly fit
        A = new Float64Array(16), g = new Float64Array(4);
      for (let n = 0; n < list.length; n++) {
        const d = diff[n];
        if (!(Math.abs(d) < limit)) continue;
        const weight = (1 - (d / limit) ** 2) ** 2;
        for (let r = 0; r < 4; r++) { const jr = J[n * 4 + r] * weight; g[r] += jr * d; for (let c = r; c < 4; c++) A[r * 4 + c] += jr * J[n * 4 + c]; }
      }
      for (let r = 0; r < 4; r++) for (let c = 0; c < r; c++) A[r * 4 + c] = A[c * 4 + r];
      const s = solve(A, g, 4);
      if (!s) return null;
      // Undo the small step that would move `before`, and add it to what is known.
      const da = 1 + s[0], db = s[1], n = da * da + db * db, ia = da / n, ib = -db / n, ix = -(ia * s[2] - ib * s[3]), iy = -(ib * s[2] + ia * s[3]);
      [a, b, tx, ty] = [a * ia - b * ib, b * ia + a * ib, a * ix - b * iy + tx, b * ix + a * iy + ty];
      if (Math.abs(s[2]) + Math.abs(s[3]) + Math.abs(s[0]) + Math.abs(s[1]) < 2e-5) break;
    }
  }
  const scale = Math.hypot(a, b);
  if (left > 30 || scale < 0.7 || scale > 1.4 || Math.hypot(tx, ty) > 0.4) return null;
  return { x: tx, y: ty, angle: Math.atan2(b, a), scale };
}

/** The camera's path: where each frame lies against the first of its scene, from the motion before each frame. A null starts a new scene. */
export function camera(motions: (Motion | null)[]): { at: Motion; scene: number }[] {
  let at = still, scene = 0;
  return motions.map((m, i) => {
    if (!m) { if (i) scene++; at = still; } else at = { x: at.x + m.x, y: at.y + m.y, angle: at.angle + m.angle, scale: at.scale * m.scale };
    return { at, scene };
  });
}

/**
 * How to move each frame, for a path sampled `fps` times a second. `strength` from 0 to 1 sets how smooth it gets, and
 * the picture is made larger by at most `most` (such as 0.15) to hide its moving edges. `shape` is its height over its width.
 */
export function steadied(path: { at: Motion; scene: number }[], fps: number, strength: number, most: number, shape: number): { moves: Motion[]; zoom: number } {
  const sigma = Math.max(0.5, fps * (0.15 + strength * 1.1)), reach = Math.ceil(sigma * 2.5), keys = ['x', 'y', 'angle', 'scale'] as const;
  const raw = path.map(({ at, scene }, i) => {
    const sum = { x: 0, y: 0, angle: 0, scale: 0 };
    let all = 0;
    for (let k = -reach; k <= reach; k++) {
      // At the ends of a scene the path is carried on by turning it around its last point, so slow moves stay moves.
      let other = path[i + k], mirror: Motion | null = null;
      if (!other || other.scene !== scene) { const side = Math.sign(k); let end = i; while (path[end + side]?.scene === scene) end += side; const back = path[end - (i + k - end)]; if (!back || back.scene !== scene) continue; mirror = path[end].at; other = back; }
      const g = Math.exp(-0.5 * (k / sigma) ** 2);
      for (const key of keys) sum[key] += (mirror ? 2 * mirror[key] - other.at[key] : other.at[key]) * g;
      all += g;
    }
    return { x: at.x - sum.x / all, y: at.y - sum.y / all, angle: at.angle - sum.angle / all, scale: at.scale / (sum.scale / all) };
  });
  // How much larger each frame would have to be so that none of its edges show.
  const needs = (m: Motion) => {
    const c = Math.cos(m.angle), s = Math.abs(Math.sin(m.angle));
    return Math.max((c + s * shape + 2 * Math.abs(m.x)) * m.scale, (c + s / shape + (2 * Math.abs(m.y)) / shape) * m.scale) - 1;
  };
  const share = raw.map((m) => { const n = needs(m); return n > most ? most / n : 1; });
  // Where that is more than allowed, frames are moved less, and the change comes on slowly.
  const wide = Math.round(fps * 0.5), low = share.map((_, i) => Math.min(...share.slice(Math.max(0, i - wide), i + wide + 1)));
  const soft = low.map((_, i) => { const part = low.slice(Math.max(0, i - wide), i + wide + 1); return part.reduce((n, v) => n + v, 0) / part.length; });
  const moves = raw.map((m, i) => ({ x: m.x * soft[i], y: m.y * soft[i], angle: m.angle * soft[i], scale: 1 + (m.scale - 1) * soft[i] }));
  return { moves, zoom: 1 + Math.min(most, Math.max(0, ...moves.map(needs))) };
}

/** What was measured in a video: when each frame shows, and how it moved against the one before. Compared by `id` alone. */
export class ShakePath {
  constructor(readonly id: string, readonly times: number[], readonly motions: (Motion | null)[]) {}
  toJSON() { return this.id; }
}
const plans = new WeakMap<ShakePath, { key: string; plan: ReturnType<typeof steadied> }>();
/** How to move the frame that shows at `time`. The plan for a path is kept, since every frame needs it. */
export function moveAt(path: ShakePath, strength: number, most: number, shape: number, time: number): { move: Motion; zoom: number } {
  const key = `${strength} ${most} ${shape}`, { times } = path;
  let have = plans.get(path);
  if (have?.key !== key) {
    const fps = (times.length - 1) / Math.max(0.001, times.at(-1)! - times[0]) || 30;
    plans.set(path, have = { key, plan: steadied(camera(path.motions), fps, strength / 100, most / 100, shape) });
  }
  let low = 0, high = times.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (times[mid] <= time + 0.002) low = mid; else high = mid - 1; }
  return { move: have.plan.moves[low] ?? still, zoom: have.plan.zoom };
}
