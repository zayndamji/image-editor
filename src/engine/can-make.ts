/** Which kinds of video this browser has an encoder for. Levels are high enough for 4K at 60 frames a second. */
const encoders = { vp9: 'vp09.00.51.08', av1: 'av01.0.13M.08', avc: 'avc1.640034' } as const;
const needs = { webm: 'vp9', av1: 'av1', mp4: 'avc', mov: 'avc', mkv: 'avc' } as const;
export type Made = keyof typeof needs;

/** The formats that can't be made at this size. An encoder that can't be asked counts as there, so that trying it tells. */
export async function cannotMake(width: number, height: number): Promise<Set<Made>> {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2), missing = new Set<string>();
  if (typeof VideoEncoder === 'undefined') return new Set(Object.keys(needs) as Made[]);
  await Promise.all(Object.entries(encoders).map(async ([kind, codec]) => {
    try { if (!(await VideoEncoder.isConfigSupported({ codec, width: even(width), height: even(height), bitrate: 2e6, framerate: 30 })).supported) missing.add(kind); } catch { /* asked in a way it doesn't know */ }
  }));
  return new Set((Object.keys(needs) as Made[]).filter((f) => missing.has(needs[f])));
}
