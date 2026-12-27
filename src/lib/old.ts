/** The plain parts of reading older video files: sizes, times, sound channels and codec names. */

const most = 4096;
/** The size to show a picture at, when a stored pixel is `aspect` times as wide as it is tall. Both sides are even. */
export function shownSize(w: number, h: number, aspect: number) {
  if (aspect > 1) w *= aspect; else h /= aspect;
  const k = Math.min(1, most / Math.max(w, h)), even = (v: number) => Math.max(2, Math.floor((v * k) / 2 + 1e-6) * 2);
  return { w: even(w), h: even(h) };
}

type Kind = 'picture' | 'sound';
/**
 * Places the times of a file on one clock that starts at 0. A missing time follows the one before. Where the file starts
 * its own clock again, as joined recordings do, it carries on from where it was.
 */
export class Timeline {
  private shift = { picture: 0, sound: 0 };
  private end: Record<Kind, number> = { picture: 0, sound: 0 };
  private last: Record<Kind, number> = { picture: -1, sound: -1 };
  constructor(private readonly start: number) {}

  /** How many seconds of picture or sound are placed. */
  get reached() { return Math.max(this.end.picture, this.end.sound); }

  /**
   * Where something that says `time` and lasts `lasts` seconds goes. Sound follows on without breaks, and only a real gap
   * moves it. A picture that is behind the one before gets null.
   */
  at(kind: Kind, time: number, lasts: number): number | null {
    let t = Number.isFinite(time) ? time - this.start + this.shift[kind] : this.end[kind];
    if (this.last[kind] >= 0 && (t < this.end[kind] - 1 || t > this.end[kind] + 30)) {
      // Picture and sound move together, so that they stay in step.
      let shift = this.end[kind] - (time - this.start);
      const other = this.shift[kind === 'picture' ? 'sound' : 'picture'];
      if (Math.abs(other - shift) < 2) shift = other;
      this.shift[kind] = shift;
      t = time - this.start + shift;
    }
    t = Math.max(0, t);
    if (kind === 'sound' && t < this.end.sound + 0.15 && this.last.sound >= 0) t = this.end.sound;
    else if (t <= this.last[kind]) return null;
    this.last[kind] = t;
    this.end[kind] = t + lasts;
    return t;
  }
}

/** Sound with more than two channels, mixed down to two. The order is left, right, center, bass, then pairs behind. */
export function mixDown(channels: Float32Array<ArrayBuffer>[]): Float32Array<ArrayBuffer>[] {
  if (channels.length <= 2) return channels;
  const side = Math.SQRT1_2, [left, right, center, , ...rest] = channels;
  return [left, right].map((own, k) => {
    const others = [center, ...(channels.length === 3 ? [] : rest.filter((_, i) => i % 2 === k))].filter(Boolean);
    const scale = 1 + side * others.length;
    return own.map((v, i) => (v + others.reduce((sum, c) => sum + c[i] * side, 0)) / scale);
  });
}

const hex = (v: number) => v.toString(16).padStart(2, '0');
/** Where the units of a raw H.264 stream begin, each with its type. */
function* units(data: Uint8Array) {
  for (let i = 0; i + 3 < data.length; i++) if (!data[i] && !data[i + 1] && data[i + 2] === 1) yield { at: i + 3, type: data[i + 3] & 31 };
}
export function hasNal(data: Uint8Array, type: number) {
  for (const u of units(data)) if (u.type === type) return true;
  return false;
}
/** The name of an H.264 stream, from its setup record or from the setup unit inside it. */
export function avcCodec(data: Uint8Array): string | null {
  const name = (at: number) => `avc1.${hex(data[at])}${hex(data[at + 1])}${hex(data[at + 2])}`;
  if (data[0] === 1 && data.length > 3) return name(1);
  for (const u of units(data)) if (u.type === 7 && u.at + 3 < data.length) return name(u.at + 1);
  return null;
}
/** The name of an HEVC stream, from its setup record. */
export function hevcCodec(data: Uint8Array): string | null {
  if (data[0] !== 1 || data.length < 13) return null;
  let compatible = 0;
  for (let i = 0; i < 32; i++) compatible |= ((data[2 + (i >> 3)] >> (7 - (i & 7))) & 1) << i;
  const limits = [...data.subarray(6, 12)];
  while (limits.length && !limits.at(-1)) limits.pop();
  return [`hvc1.${['', 'A', 'B', 'C'][data[1] >> 6]}${data[1] & 31}`, (compatible >>> 0).toString(16), `${data[1] & 32 ? 'H' : 'L'}${data[12]}`, ...limits.map((v) => v.toString(16))].join('.');
}
