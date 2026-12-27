import { keptParts } from './parts';
import type { Clip } from './video';

// Reads and writes SRT and WebVTT. Times are in seconds.

export interface Cue { id: number; from: number; to: number; text: string }
/** `size` is a percentage of the picture's shorter side. */
export interface SubtitleStyle { size: number; color: string; background: 'outline' | 'box'; place: 'bottom' | 'top' }
export interface Subtitles { cues: Cue[]; /** Whether they are part of the picture. */ burn: boolean; style: SubtitleStyle }
export const noSubtitles: Subtitles = { cues: [], burn: true, style: { size: 6, color: '#ffffff', background: 'outline', place: 'bottom' } };

const stamp = /^\s*((?:\d+:)?\d+:\d+(?:[.,]\d+)?)\s*-->\s*((?:\d+:)?\d+:\d+(?:[.,]\d+)?)/;
const seconds = (t: string) => t.replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

/** Subtitles in order of time, or none when the text isn't a subtitle file. Tags inside the text stay. */
export function readSubtitles(text: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n'), at = lines.findIndex((l) => stamp.test(l));
    if (at < 0 || /^(NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const [, from, to] = lines[at].match(stamp)!, words = lines.slice(at + 1).join('\n').trim();
    if (words && seconds(to) > seconds(from)) cues.push({ id: 0, from: seconds(from), to: seconds(to), text: words });
  }
  return cues.sort((a, b) => a.from - b.from).map((c, i) => ({ ...c, id: i + 1 }));
}

function time(t: number, point: string) {
  const ms = Math.round(t * 1000), two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${point}${String(ms % 1000).padStart(3, '0')}`;
}
export function writeSubtitles(cues: Cue[], kind: 'srt' | 'vtt'): string {
  const point = kind === 'srt' ? ',' : '.';
  const blocks = cues.filter((c) => c.text.trim()).map((c, i) =>
    `${kind === 'srt' ? `${i + 1}\n` : ''}${time(c.from, point)} --> ${time(c.to, point)}\n${c.text.trim().replace(/\n\s*\n/g, '\n')}\n`);
  return `${kind === 'vtt' ? 'WEBVTT\n\n' : ''}${blocks.join('\n')}`;
}

export const shiftCues = (cues: Cue[], by: number): Cue[] => cues.map((c) => ({ ...c, from: Math.max(0, c.from + by), to: c.to + by })).filter((c) => c.to > 0.05);

/** The same subtitles in the time of the edited video. What was cut out takes its subtitles along. */
export function cutCues(cues: Cue[], clip: Clip, duration: number): Cue[] {
  const kept = keptParts(clip, duration), speed = clip.speed / 100;
  return cues.flatMap((c) => {
    let before = 0, from: number | null = null, to = 0;
    for (const p of kept) {
      const a = Math.max(c.from, p.start), b = Math.min(c.to, p.end);
      if (b - a > 0.02) { from ??= before + a - p.start; to = before + b - p.start; }
      before += p.end - p.start;
    }
    return from === null ? [] : [{ ...c, from: from / speed, to: to / speed }];
  });
}

/** Text without formatting tags, for drawing. */
export const plainText = (text: string) => text.replace(/<\/?[a-z][^>]*>|\{\\[^}]*\}/gi, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** Breaks text into lines no wider than `most`, as told by `width`. */
export function wrapText(text: string, most: number, width: (s: string) => number): string[] {
  return text.split('\n').flatMap((line) => {
    const out: string[] = [];
    let now = '';
    for (let word of line.split(' ')) {
      if (now && width(`${now} ${word}`) <= most) { now += ` ${word}`; continue; }
      if (now) out.push(now);
      while (width(word) > most && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && width(word.slice(0, n)) > most) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      now = word;
    }
    return [...out, now];
  });
}
