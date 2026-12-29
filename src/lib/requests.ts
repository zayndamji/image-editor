import { readTime } from './video';

// Reads short requests such as "under 500 kb" or "trim 0:05 to 0:20". Set phrases and their usual variants only, no guessing.

export type Target = 'jpeg' | 'png' | 'webp' | 'avif' | 'jxl' | 'tiff' | 'gif' | 'bmp' | 'ico' | 'mp4' | 'webm' | 'av1' | 'mov' | 'mkv' | 'mp3' | 'm4a' | 'wav' | 'flac' | 'opus';
export type AdjustKey = 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'exposure' | 'highlights' | 'shadows' | 'vibrance' | 'tint' | 'hue' | 'whites' | 'blacks';
export type EffectKey = 'blur' | 'sharpen' | 'pixelate' | 'noise' | 'vignette' | 'glow';
export type Request =
  | { do: 'convert'; to: Target }
  | { do: 'size'; bytes: number }
  | { do: 'quality'; value: number }
  | { do: 'resize'; by: 'width' | 'height' | 'percent' | 'exact'; value: number; height?: number }
  | { do: 'crop'; ratio: number; name: string; circle?: boolean }
  | { do: 'turn'; quarters: 1 | 2 | 3 }
  | { do: 'tilt'; angle: number }
  | { do: 'flip'; axis: 'h' | 'v' }
  /** `to` is null for the end, and `less` is how much of the end goes. */
  | { do: 'trim'; from: number; to: number | null; less?: number }
  /** To a value, or by an amount from where it is. */
  | { do: 'adjust'; key: AdjustKey; value?: number; by?: number }
  | { do: 'effect'; key: EffectKey; value: number }
  | { do: 'speed'; percent: number }
  | { do: 'volume'; db: number }
  | { do: 'mute' }
  | { do: 'text'; text: string };

const kinds: Record<string, Target> = {
  jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', avif: 'avif', jxl: 'jxl', 'jpeg xl': 'jxl', tif: 'tiff', tiff: 'tiff', gif: 'gif', bmp: 'bmp', ico: 'ico', favicon: 'ico',
  mp4: 'mp4', webm: 'webm', av1: 'av1', mov: 'mov', mkv: 'mkv', mp3: 'mp3', m4a: 'm4a', aac: 'm4a', wav: 'wav', flac: 'flac', opus: 'opus', ogg: 'opus',
};
const kind = `(${Object.keys(kinds).sort((a, b) => b.length - a.length).join('|')})`, num = '([+-]?\\d+(?:\\.\\d+)?)', time = '((?:\\d+:){0,2}\\d+(?:\\.\\d+)?)', secs = '(?: ?(?:s|secs?|seconds?))?';
const adjusts: Record<string, AdjustKey> = {
  brightness: 'brightness', contrast: 'contrast', saturation: 'saturation', color: 'saturation', warmth: 'warmth', temperature: 'warmth', exposure: 'exposure', highlights: 'highlights', shadows: 'shadows',
  vibrance: 'vibrance', tint: 'tint', hue: 'hue', whites: 'whites', blacks: 'blacks',
};
const effects: Record<string, EffectKey> = { blur: 'blur', sharpen: 'sharpen', sharpness: 'sharpen', pixelate: 'pixelate', grain: 'noise', noise: 'noise', vignette: 'vignette', glow: 'glow' };
const steps: Record<string, [AdjustKey, number]> = { brighter: ['brightness', 20], lighter: ['brightness', 20], darker: ['brightness', -20], warmer: ['warmth', 20], cooler: ['warmth', -20], colder: ['warmth', -20] };
const units: Record<string, number> = { k: 1e3, m: 1e6, g: 1e9 };

/** Words that say nothing about what is meant. */
const filler = /\b(please|the|a|an|my|this|it|its|image|photo|picture|video|sound|file|can you|i want|want)\b/g;
/** One phrase, tried on all that was typed. */
const says = (text: string, pattern: string) => new RegExp(`^(?:${pattern})$`).exec(text);

export function readRequests(typed: string): Request[] {
  // What to write keeps its capitals, so it is read first.
  const written = /^\s*(?:add|write|put|type)(?: (?:the )?(?:text|words?|caption))? +["“'](.+?)["”']\s*$/i.exec(typed) ?? /^\s*(?:add|write|put) (?:the )?(?:text|words?|caption) +(.+?)\s*$/i.exec(typed) ?? /^\s*text +["“'](.+?)["”']\s*$/i.exec(typed);
  if (written) return [{ do: 'text', text: written[1] }];
  if (/^\s*(?:mute|(?:remove|delete|drop|no|without) (?:the )?(?:sound|audio))(?: it| this)?\s*$/i.test(typed)) return [{ do: 'mute' }];
  const t = typed.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/[–—]/g, '-').replace(filler, ' ').replace(/\s+/g, ' ').trim();
  const one = read(t);
  return one ? [one] : [];
}

function read(t: string): Request | null {
  let m: RegExpExecArray | null;
  if ((m = says(t, `(?:(?:convert|change|turn|make|save|export|download)(?: (?:in)?to| as)?|to|as|\\.?\\w+ (?:in)?to) ?\\.?${kind}`)) || (m = says(t, `\\.?${kind}`))) return { do: 'convert', to: kinds[m[1]] };

  if ((m = says(t, `(?:(?:compress|shrink|reduce|make|smaller|limit)?(?: smaller)? ?(?:to|than|under|below|at most|less than|max(?:imum)?|up to|within)? ?)${num} ?(k|m|g)(?:b|ilobytes?|egabytes?|igabytes?)`)) && Number(m[1]) > 0) return { do: 'size', bytes: Math.round(Number(m[1]) * units[m[2]]) };
  if ((m = says(t, `(?:set )?quality(?: to| of)? ${num} ?%?|(?:compress|shrink)(?: to| at)?(?: quality)? ${num} ?%?`))) { const value = Number(m[1] ?? m[2]); return value >= 1 && value <= 100 ? { do: 'quality', value: Math.round(value) } : null; }

  if ((m = says(t, `crop(?: to)? ${num} ?(?:x|:|by|\\/) ?${num}|${num} ?: ?${num}`))) {
    const [w, h] = m[1] ? [m[1], m[2]] : [m[3], m[4]];
    // Large numbers after "crop" are pixels, not a shape.
    if (Number(w) > 0 && Number(h) > 0 && Number(w) <= 100 && Number(h) <= 100) return { do: 'crop', ratio: Number(w) / Number(h), name: `${w}:${h}` };
  }
  if (says(t, '(?:crop )?(?:to |as )?square|crop square')) return { do: 'crop', ratio: 1, name: 'a square' };
  if (says(t, '(?:crop |cut )?(?:to |as )?(?:circle|round)|(?:crop|cut) (?:to )?circle')) return { do: 'crop', ratio: 1, name: 'a circle', circle: true };

  if ((m = says(t, `(?:resize|scale|make)?(?: to)? ?${num} ?(?:px|pixels?)? ?(?:x|×|by|\\*) ?${num} ?(?:px|pixels?)?`))) { const value = Math.round(Number(m[1])), height = Math.round(Number(m[2])); return value >= 16 && height >= 16 ? { do: 'resize', by: 'exact', value, height } : null; }
  if (says(t, '(?:resize |scale |make )?(?:to )?half(?: size| as large)')) return { do: 'resize', by: 'percent', value: 50 };
  if ((m = says(t, `(?:resize|scale)(?: to| by)? ${num} ?(?:%|percent)`))) return positive(m[1], 1000) ? { do: 'resize', by: 'percent', value: Number(m[1]) } : null;
  if ((m = says(t, `(?:resize |scale |make )?(?:to )?(?:height(?: of| to)? ${num} ?(?:px|pixels?)?|${num} ?(?:px|pixels?)? (?:tall|high|height))`))) return positive(m[1] ?? m[2]) ? { do: 'resize', by: 'height', value: Math.round(Number(m[1] ?? m[2])) } : null;
  if ((m = says(t, `(?:resize|scale)(?: to)?(?: width)?(?: of)? ${num} ?(?:px|pixels?)?(?: (?:wide|width))?|width(?: of| to)? ${num} ?(?:px|pixels?)?|${num} ?(?:px|pixels?)(?: wide| width)?`))) { const v = m[1] ?? m[2] ?? m[3]; return positive(v) ? { do: 'resize', by: 'width', value: Math.round(Number(v)) } : null; }

  if (says(t, '(?:rotate|turn) (?:to )?(?:left|counterclockwise|anticlockwise)')) return { do: 'turn', quarters: 3 };
  if (says(t, '(?:rotate|turn) (?:to )?(?:right|clockwise)')) return { do: 'turn', quarters: 1 };
  if (says(t, '(?:rotate |turn |flip )?upside down')) return { do: 'turn', quarters: 2 };
  if ((m = says(t, `(rotate|turn|straighten|tilt)(?: by)? ${num} ?(?:°|deg|degrees?)?`))) {
    const angle = Number(m[2]), quarters = ((angle / 90) % 4 + 4) % 4;
    if (Number.isInteger(quarters) && quarters) return { do: 'turn', quarters: quarters as 1 | 2 | 3 };
    return angle && Math.abs(angle) <= 45 ? { do: 'tilt', angle } : null;
  }
  if (says(t, '(?:flip|mirror) (?:vertical(?:ly)?|up|down|top to bottom)')) return { do: 'flip', axis: 'v' };
  if (says(t, '(?:flip|mirror)(?: horizontal(?:ly)?| across| sideways| left to right)?')) return { do: 'flip', axis: 'h' };

  if ((m = says(t, `(?:trim|cut|keep|clip)(?: to)?(?: from| between)? ${time}${secs} ?(?:to|-|and|until) ?${time}${secs}`))) { const from = readTime(m[1])!, to = readTime(m[2])!; return to > from ? { do: 'trim', from, to } : null; }
  if ((m = says(t, `(?:cut|remove|delete|drop|skip)(?: off| out)? first ${time}${secs}|(?:trim )?start (?:at|from) ${time}${secs}`))) return { do: 'trim', from: readTime(m[1] ?? m[2])!, to: null };
  if ((m = says(t, `(?:cut|remove|delete|drop|trim)(?: off| out)? last ${time}${secs}`))) return { do: 'trim', from: 0, to: null, less: readTime(m[1])! };
  if ((m = says(t, `(?:keep |trim |trim to )?first ${time}${secs}|(?:trim )?end at ${time}${secs}`))) { const to = readTime(m[1] ?? m[2])!; return to > 0 ? { do: 'trim', from: 0, to } : null; }

  if (steps[t]) return { do: 'adjust', key: steps[t][0], by: steps[t][1] };
  const names = Object.keys(adjusts).join('|');
  if ((m = says(t, `(more|less|increase|decrease|raise|lower) (${names})`))) return { do: 'adjust', key: adjusts[m[2]], by: ['more', 'increase', 'raise'].includes(m[1]) ? 20 : -20 };
  if ((m = says(t, `(?:set )?(${names})(?: to)? ${num} ?%?`))) return { do: 'adjust', key: adjusts[m[1]], value: Number(m[2]) };
  if ((m = says(t, `(?:add |set )?(${Object.keys(effects).join('|')})(?: to| by)? ${num} ?%?`)) && Number(m[2]) >= 0) return { do: 'effect', key: effects[m[1]], value: Math.min(100, Number(m[2])) };

  if ((m = says(t, `(?:speed|play)?(?: up)?(?: to| at)? ?${num} ?(?:x|×|times)(?: speed| faster)?`)) && Number(m[1]) > 0) return { do: 'speed', percent: Math.round(Number(m[1]) * 100) };
  if ((m = says(t, `speed(?: to)? ${num} ?(?:%|percent)`)) && Number(m[1]) > 0) return { do: 'speed', percent: Math.round(Number(m[1])) };
  if (says(t, 'faster|speed up|double speed')) return { do: 'speed', percent: 200 };
  if (says(t, 'slower|slow down|slow motion|half speed')) return { do: 'speed', percent: 50 };
  if (says(t, 'louder|volume up')) return { do: 'volume', db: 6 };
  if (says(t, 'quieter|volume down')) return { do: 'volume', db: -6 };
  if ((m = says(t, `volume(?: to| by)? ${num} ?(?:db)?`))) return { do: 'volume', db: Number(m[1]) };
  return null;
}
const positive = (v: string, most = 16000) => Number(v) >= 1 && Number(v) <= most;

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const idle = new Set(['the', 'a', 'an', 'to', 'my', 'this', 'it', 'please', 'of', 'in', 'for']);
/** Whether one letter is missing, added, wrong or swapped with the next. Only for words long enough to tell. */
function slip(a: string, b: string): boolean {
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** How well a command fits what was typed: 0 for not at all. All words must be found. Names count more than other words, and beginnings more than middles. */
export function match(typed: string, { name, words }: { name: string; words: string[] }): number {
  const q = plain(typed).trim(), asked = q.split(/\s+/).filter((w) => w && !idle.has(w));
  if (!asked.length) return 0;
  const n = plain(name), names = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean), others = words.map(plain), parts = others.flatMap((w) => w.split(/[^\p{L}\p{N}]+/u));
  let score = n === q ? 100 : n.startsWith(q) ? 60 - Math.min(20, n.length - q.length) / 2 : others.includes(q) ? 45 : others.some((w) => w.startsWith(q)) ? 25 : 0;
  let slips = 0;
  for (const w of asked) {
    const s = names.some((p) => p === w) ? 12 : names.some((p) => p.startsWith(w)) ? 10 : parts.some((p) => p === w) ? 7 : parts.some((p) => p.startsWith(w)) ? 5
      : w.length > 2 && (n.includes(w) || others.some((o) => o.includes(w))) ? 2 : 0;
    if (!s && [...names, ...parts].some((p) => slip(w, p))) { slips++; continue; }
    if (!s) return 0;
    score += s;
  }
  // A guess at a slip counts little, so that it only shows when nothing fits as typed.
  return slips ? (1 + score) / 20 : score;
}
