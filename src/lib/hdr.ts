// HDR to standard colour.
//
// Browsers disagree about HDR frames: Chrome converts the colours but makes them half as bright, and Safari hands
// over the raw signal as if it were standard colour. So the engine decodes a small grey ramp, whose signal goes from
// 0 to 1 in 16 steps, and passes what came out to `hdrCorrection`, which works out what to undo.

type Rgb = [number, number, number];
export type Hdr = 'hlg' | 'pq';

const white = 203, brightest = 1000 / white; // nits of plain white, and the brightest light that is kept, against it
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSignal = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hlgScene = (s: number) => (s <= 0.5 ? (s * s) / 3 : (Math.exp((s - 0.55991073) / 0.17883277) + 0.28466892) / 12);
function pqNits(s: number) {
  const p = Math.max(0, s) ** (1 / 78.84375);
  return 10_000 * (Math.max(0, p - 0.8359375) / (18.8515625 - 18.6875 * p)) ** (1 / 0.1593017578125);
}

/** Light of each colour against plain white, still in the wide BT.2020 colours. */
function light(kind: Hdr, c: Rgb): Rgb {
  if (kind === 'pq') return c.map((s) => pqNits(s) / white) as Rgb;
  const [r, g, b] = c.map((s) => hlgScene(Math.max(0, s))), y = 0.2627 * r + 0.678 * g + 0.0593 * b, k = (y ** 0.2 * 1000) / white;
  return [r * k, g * k, b * k];
}

/** Leaves darker parts alone and squeezes highlights into what is left, so bright skies keep their detail. */
function squeeze(x: number) {
  const knee = 0.7, t = (x - knee) / (1 - knee), top = (brightest - knee) / (1 - knee);
  return x <= knee ? x : Math.min(1, knee + ((1 - knee) * t * (1 + t / top ** 2)) / (1 + t));
}
function finish([r, g, b]: Rgb): Rgb {
  const m = Math.max(r, g, b), k = m > 0 ? squeeze(m) / m : 0;
  return [r, g, b].map((v) => toSignal(Math.min(1, Math.max(0, v * k)))) as Rgb;
}

/** `ramp` is the grey ramp as this browser shows it, 0 to 255. */
export function hdrCorrection(kind: Hdr, ramp: number[]): (r: number, g: number, b: number) => Rgb {
  const steps = ramp.length - 1;
  if (ramp.every((v, i) => Math.abs(v - (i / steps) * 255) <= 4)) {
    return (r, g, b) => {
      // The browser turned the picture into RGB with the BT.709 recipe. Go back, and use the BT.2020 one.
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, u = (b - y) / 1.8556, v = (r - y) / 1.5748;
      const R = y + 1.4746 * v, B = y + 1.8814 * u, G = (y - 0.2627 * R - 0.0593 * B) / 0.678;
      const [lr, lg, lb] = light(kind, [R, G, B]);
      return finish([1.6605 * lr - 0.5876 * lg - 0.0728 * lb, -0.1246 * lr + 1.1329 * lg - 0.0083 * lb, -0.0182 * lr - 0.1006 * lg + 1.1187 * lb]);
    };
  }
  // The colours are right. Find the real brightness behind each shown one.
  const points: [number, number][] = [];
  ramp.forEach((v, i) => {
    const shown = toLinear(v / 255), real = light(kind, [i / steps, i / steps, i / steps])[1];
    if (v >= 40 && shown > (points.at(-1)?.[0] ?? 0) + 1e-4) points.push([shown, real]);
  });
  if (!points.length) return (r, g, b) => [r, g, b];
  const real = (m: number) => {
    const at = points.findIndex(([shown]) => shown >= m);
    if (at === 0) return (m / points[0][0]) * points[0][1];
    if (at < 0) return points.at(-1)![1];
    const [a, b] = [points[at - 1], points[at]];
    return a[1] + ((m - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  };
  return (r, g, b) => {
    const c = [r, g, b].map(toLinear), m = Math.max(...c), k = m > 0 ? real(m) / m : 0;
    return finish([c[0] * k, c[1] * k, c[2] * k]);
  };
}
