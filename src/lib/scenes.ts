/** Finding where a video changes from one scene to the next. It looks at small pictures of every frame, in order. */

/** The size of the small pictures. */
export const sceneSize = { w: 48, h: 27 };
const shortest = 0.4;

/** How different two small pictures are, from 0 to 1: where things are, and how much there is of each color. */
function apart(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let place = 0;
  const count = new Float32Array(3 * 17), pixels = a.length / 4;
  /** Shared between the two nearest steps, so that a slow fade doesn't jump from one to the next. */
  const add = (from: number, value: number, n: number) => { const at = value / 16, low = Math.floor(at); count[from + low] += n * (1 - at + low); count[from + low + 1] += n * (at - low); };
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) {
    place += Math.abs(a[i + c] - b[i + c]);
    add(c * 17, a[i + c], 1);
    add(c * 17, b[i + c], -1);
  }
  return (place / (pixels * 3 * 255) + count.reduce((n, v) => n + Math.abs(v), 0) / (pixels * 6)) / 2;
}

export class SceneFinder {
  private older: Uint8ClampedArray | null = null;
  private old: Uint8ClampedArray | null = null;
  private seen: { time: number; change: number; around: number }[] = [];
  /** RGBA of `sceneSize`. */
  push(time: number, picture: Uint8ClampedArray) {
    if (this.older) this.seen.at(-1)!.around = apart(this.older, picture); // from before that frame to after it
    this.seen.push({ time, change: this.old ? apart(this.old, picture) : 0, around: Infinity });
    this.older = this.old;
    this.old = picture;
  }
  /** The times at which a new scene begins. `sensitivity` goes from 0 to 100. */
  cuts(sensitivity = 50): number[] {
    const { seen } = this, least = 0.3 * 0.12 ** (sensitivity / 100), out: number[] = [];
    seen.forEach(({ time, change, around }, i) => {
      if (change < least || time - (out.at(-1) ?? seen[0].time) < shortest) return;
      // Fast movement changes every frame a lot, so a cut has to stand out. A flash goes back to what was there before.
      const near = seen.slice(Math.max(1, i - 6), i + 7).filter((_, k) => k !== i - Math.max(1, i - 6)).map((s) => s.change).sort((a, b) => a - b);
      if (change > 3 * (near[Math.floor(near.length / 2)] ?? 0) && around > change * 0.5 && seen[i - 1].around > change * 0.5) out.push(time);
    });
    return out;
  }
}
