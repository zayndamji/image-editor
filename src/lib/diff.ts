/** Comparing two texts line by line, and two lines word by word. */
export interface DiffRow {
  kind: 'same' | 'out' | 'in';
  text: string;
  /** Line numbers in the first and the second text, counting from 1. */
  a?: number;
  b?: number;
  /** The changed line this one is paired with, for marking words. */
  other?: string;
}
export interface Comparison { rows: DiffRow[]; removed: number; added: number; /** The row each difference starts at. */ blocks: number[] }

/** Past this many changes in one stretch, it is shown as replaced rather than searched further. */
const mostWork = 4000;

/** Where the shortest way through two stretches crosses its middle, by Myers' method from both ends. */
function middle(a: Int32Array, b: Int32Array, a0: number, a1: number, b0: number, b1: number, down: Int32Array, up: Int32Array): [number, number] | null {
  const n = a1 - a0, m = b1 - b0, delta = n - m, odd = (delta & 1) !== 0, mid = down.length >> 1;
  down[mid + 1] = 0;
  up[mid + 1] = 0;
  for (let d = 0; d <= Math.min(mostWork, (n + m + 1) >> 1); d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && down[mid + k - 1] < down[mid + k + 1]) ? down[mid + k + 1] : down[mid + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[a0 + x] === b[b0 + y]) { x++; y++; }
      down[mid + k] = x;
      const c = delta - k;
      if (odd && c >= -(d - 1) && c <= d - 1 && x + up[mid + c] >= n && x <= n && y <= m && y >= 0) return [a0 + x, b0 + y];
    }
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && up[mid + k - 1] < up[mid + k + 1]) ? up[mid + k + 1] : up[mid + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[a1 - 1 - x] === b[b1 - 1 - y]) { x++; y++; }
      up[mid + k] = x;
      const c = delta - k;
      if (!odd && c >= -d && c <= d && x + down[mid + c] >= n && x <= n && y <= m && y >= 0) return [a1 - x, b1 - y];
    }
  }
  return null;
}

/** Marks which items of each list are not part of what the two have in common. */
function changed(a: Int32Array, b: Int32Array): [Uint8Array, Uint8Array] {
  const out = new Uint8Array(a.length), into = new Uint8Array(b.length);
  const size = 2 * Math.min(mostWork, a.length + b.length) + 5, down = new Int32Array(size), up = new Int32Array(size);
  const todo: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (todo.length) {
    let [a0, a1, b0, b1] = todo.pop()!;
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) { a0++; b0++; }
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) { a1--; b1--; }
    const split = a0 < a1 && b0 < b1 ? middle(a, b, a0, a1, b0, b1, down, up) : null;
    if (split && (split[0] !== a0 || split[1] !== b0) && (split[0] !== a1 || split[1] !== b1)) {
      todo.push([a0, split[0], b0, split[1]], [split[0], a1, split[1], b1]);
    } else {
      out.fill(1, a0, a1);
      into.fill(1, b0, b1);
    }
  }
  return [out, into];
}

/** Like `changed`, for lists of strings. Items found on one side only are set aside first, which keeps it quick. */
function differences(a: string[], b: string[]): [Uint8Array, Uint8Array] {
  const ids = new Map<string, number>();
  const id = (s: string) => ids.get(s) ?? (ids.set(s, ids.size), ids.size - 1);
  const left = a.map(id), right = b.map(id), inLeft = new Set(left), inRight = new Set(right);
  const keptLeft = left.flatMap((v, i) => (inRight.has(v) ? [i] : [])), keptRight = right.flatMap((v, i) => (inLeft.has(v) ? [i] : []));
  const [x, y] = changed(Int32Array.from(keptLeft, (i) => left[i]), Int32Array.from(keptRight, (i) => right[i]));
  const out = new Uint8Array(a.length).fill(1), into = new Uint8Array(b.length).fill(1);
  keptLeft.forEach((i, n) => (out[i] = x[n]));
  keptRight.forEach((i, n) => (into[i] = y[n]));
  return [out, into];
}

const linesOf = (text: string) => (text ? (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n') : []);

export function compareTexts(first: string, second: string, how: { ignoreSpaces?: boolean } = {}): Comparison {
  const a = linesOf(first), b = linesOf(second), plain = (l: string) => l.replace(/\s+/g, ' ').trim();
  const [out, into] = how.ignoreSpaces ? differences(a.map(plain), b.map(plain)) : differences(a, b);
  const rows: DiffRow[] = [], blocks: number[] = [];
  let removed = 0, added = 0, i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (!out[i] && !into[j] && i < a.length && j < b.length) { rows.push({ kind: 'same', text: a[i], a: ++i, b: ++j }); continue; }
    const gone: DiffRow[] = [], come: DiffRow[] = [];
    while (i < a.length && out[i]) gone.push({ kind: 'out', text: a[i], a: ++i });
    while (j < b.length && into[j]) come.push({ kind: 'in', text: b[j], b: ++j });
    for (let n = 0; n < Math.min(gone.length, come.length); n++) { gone[n].other = come[n].text; come[n].other = gone[n].text; }
    blocks.push(rows.length);
    for (const row of gone) rows.push(row);
    for (const row of come) rows.push(row);
    removed += gone.length;
    added += come.length;
  }
  return { rows, removed, added, blocks };
}

const words = /[\p{L}\p{N}\p{M}_]+|\s+|./gu;
/** `line` in pieces, each with whether it differs from `other`. Lines with little in common aren't marked. */
export function wordDiff(line: string, other: string): [string, boolean][] {
  if (line.length + other.length > 4000) return [[line, false]];
  const a = line.match(words) ?? [], b = other.match(words) ?? [], [out] = differences(a, b);
  const common = a.reduce((n, w, i) => n + (out[i] || !w.trim() ? 0 : w.length), 0);
  if (common < 0.25 * Math.min(line.replace(/\s/g, '').length, other.replace(/\s/g, '').length)) return [[line, false]];
  // A space between two changed words is part of the change.
  for (let i = 1; i < a.length - 1; i++) if (!a[i].trim() && out[i - 1] && out[i + 1]) out[i] = 1;
  const pieces: [string, boolean][] = [];
  a.forEach((word, i) => {
    const marked = !!out[i];
    if (pieces.length && pieces.at(-1)![1] === marked) pieces.at(-1)![0] += word;
    else pieces.push([word, marked]);
  });
  return pieces;
}
