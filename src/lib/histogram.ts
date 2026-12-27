import type { Adjust } from './doc';

export interface Histogram { red: Uint32Array; green: Uint32Array; blue: Uint32Array; light: Uint32Array; total: number }

/** How many pixels have each value from 0 to 255. Clear pixels don't count. */
export function histogram(d: Uint8ClampedArray): Histogram {
  const h: Histogram = { red: new Uint32Array(256), green: new Uint32Array(256), blue: new Uint32Array(256), light: new Uint32Array(256), total: 0 };
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    h.red[d[i]]++; h.green[d[i + 1]]++; h.blue[d[i + 2]]++;
    h.light[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
    h.total++;
  }
  return h;
}

/** The value that this share of the pixels lies below. */
function level(counts: Uint32Array, total: number, share: number): number {
  let sum = 0;
  for (let v = 0; v < 256; v++) { sum += counts[v]; if (sum > total * share) return v; }
  return 255;
}

export type Fix = Pick<Adjust, 'blacks' | 'whites' | 'brightness'>;

/**
 * A careful automatic fix: the darkest and brightest half percent go to black and white, and a picture that is mostly
 * dark or mostly bright is moved a little towards the middle.
 */
export function autoFix(h: Histogram): Fix {
  if (!h.total) return { blacks: 0, whites: 0, brightness: 0 };
  const low = level(h.light, h.total, 0.005) / 255, high = level(h.light, h.total, 0.995) / 255;
  // The reverse of the two ends in `adjustTables`, where 100 cuts off two fifths.
  const blacks = -Math.round(Math.min(0.4, low) * 250), whites = Math.round(Math.min(0.4, 1 - high) * 250);
  const dark = Math.min(0.4, low), middle = (level(h.light, h.total, 0.5) / 255 - dark) / (1 - dark - Math.min(0.4, 1 - high));
  const wanted = middle < 0.35 ? 0.4 : middle > 0.65 ? 0.6 : middle;
  const brightness = wanted === middle || middle <= 0 || middle >= 1 ? 0 : Math.round(Math.min(40, Math.max(-40, -60 * Math.log2(Math.log(wanted) / Math.log(middle)))));
  return { blacks: blacks + 0, whites: whites + 0, brightness };
}
