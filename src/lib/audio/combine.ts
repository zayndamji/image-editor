/** Joining, mixing and splitting sounds. Used by the audio editor, and usable for music under a video. */
import { Resampler, type Channels } from '../sound';
import { findSilences, type Span } from './silence';

export interface Source { channels: Channels; rate: number }

/** The same sound at another sample rate. */
export function resample(channels: Channels, from: number, to: number): Channels {
  if (from === to) return channels;
  const r = new Resampler(channels.length, from, to), body = r.push(channels), tail = r.end();
  return body.map((c, i) => { const out = new Float32Array(c.length + tail[i].length); out.set(c); out.set(tail[i], c.length); return out; });
}

/** Gives all the sounds the highest rate and the most channels among them. A mono sound goes to both sides. */
export function conform(sounds: Source[]): { parts: Channels[]; rate: number } {
  const rate = Math.max(...sounds.map((s) => s.rate)), count = Math.max(...sounds.map((s) => s.channels.length));
  return { rate, parts: sounds.map((s) => { const c = resample(s.channels, s.rate, rate); return Array.from({ length: count }, (_, i) => c[Math.min(i, c.length - 1)]); }) };
}

/** One after another. With `crossfade` seconds, the end of each fades into the start of the next. */
export function joinSounds(parts: Channels[], rate: number, crossfade: number): Channels {
  const over = parts.slice(1).map((p, i) => Math.floor(Math.min(crossfade * rate, parts[i][0].length / 2, p[0].length / 2)));
  const length = parts.reduce((n, p) => n + p[0].length, 0) - over.reduce((n, v) => n + v, 0);
  return parts[0].map((_, c) => {
    const out = new Float32Array(length);
    let at = 0;
    parts.forEach((p, n) => {
      const from = n ? over[n - 1] : 0, next = over[n] ?? 0, data = p[c];
      at -= from;
      // Equal power fades keep the loudness the same through the join.
      for (let i = 0; i < data.length; i++) {
        let v = data[i];
        if (i < from) v *= Math.sin((Math.PI / 2) * ((i + 0.5) / from));
        if (i >= data.length - next) v *= Math.cos((Math.PI / 2) * ((i - (data.length - next) + 0.5) / next));
        out[at + i] = Math.min(1, Math.max(-1, out[at + i] + v));
      }
      at += data.length;
    });
    return out;
  });
}

/** A sound in a mix: when it starts, in seconds, and how much louder or quieter it is, in dB. */
export interface Track { channels: Channels; offset: number; db: number }

/** Plays the tracks together. They must have the same rate and number of channels, as `conform` gives. */
export function mixSounds(tracks: Track[], rate: number): Channels {
  const starts = tracks.map((t) => Math.round(Math.max(0, t.offset) * rate)), length = Math.max(...tracks.map((t, i) => starts[i] + t.channels[0].length));
  return tracks[0].channels.map((_, c) => {
    const out = new Float32Array(length);
    tracks.forEach((t, n) => {
      const data = t.channels[c], k = 10 ** (t.db / 20), at = starts[n];
      for (let i = 0; i < data.length; i++) out[at + i] += data[i] * k;
    });
    for (let i = 0; i < length; i++) out[i] = Math.min(1, Math.max(-1, out[i]));
    return out;
  });
}

export function splitByTime(seconds: number, each: number): Span[] {
  // A last piece under a tenth of a second is added to the one before.
  const n = Math.max(1, Math.ceil((seconds - 0.1) / each));
  return Array.from({ length: n }, (_, i) => ({ from: i * each, to: i === n - 1 ? seconds : (i + 1) * each }));
}

export function splitEqual(seconds: number, parts: number): Span[] {
  return Array.from({ length: parts }, (_, i) => ({ from: (i * seconds) / parts, to: ((i + 1) * seconds) / parts }));
}

/** Cuts in the middle of each pause of at least `pause` seconds. A pause at the start or end makes no empty part. */
export function splitAtPauses(source: Channels, rate: number, threshold: number, pause: number): Span[] {
  const seconds = source[0].length / rate;
  const cuts = findSilences(source, rate, threshold, pause).filter((s) => s.from > 0 && s.to < seconds - 0.001).map((s) => (s.from + s.to) / 2);
  return [0, ...cuts].map((from, i) => ({ from, to: cuts[i] ?? seconds }));
}
