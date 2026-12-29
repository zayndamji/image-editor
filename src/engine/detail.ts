/** Frames of one stretch of a video, in order, at the size it will have. The caller of `next` closes each. */
export type Stretch = AsyncIterable<VideoFrame>;

/**
 * How many bits a second a video needs in VP9 at a quantizer, worked out from a few short stretches of it. The quantizer
 * keeps the look the same, so this tells how detailed the video is. Null where the browser can't do it.
 */
export async function neededRate(stretches: Stretch[], { w, h, fps, quantizer, keyEvery }: { w: number; h: number; fps: number; quantizer: number; keyEvery: number }): Promise<number | null> {
  const config: VideoEncoderConfig = { codec: 'vp09.00.51.08', width: w, height: h, framerate: fps, bitrateMode: 'quantizer' };
  if (!(await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return null;
  let keys = 0, keyBytes = 0, others = 0, otherBytes = 0, failed = false;
  const encoder = new VideoEncoder({
    output: (c) => { if (c.type === 'key') { keys++; keyBytes += c.byteLength; } else { others++; otherBytes += c.byteLength; } },
    error: () => { failed = true; },
  });
  try {
    encoder.configure(config);
    let n = 0;
    for (const frames of stretches) {
      let first = true;
      for await (const frame of frames) {
        // The browser needs rising times, whatever the stretch.
        const timed = new VideoFrame(frame, { timestamp: Math.round((n++ * 1e6) / fps) });
        frame.close();
        encoder.encode(timed, { keyFrame: first, vp9: { quantizer } } as VideoEncoderEncodeOptions);
        timed.close();
        first = false;
      }
      await encoder.flush();
    }
  } catch { return null; } finally { if (encoder.state !== 'closed') encoder.close(); }
  return failed || !keys || others < 8 ? null : 8 * ((otherBytes / others) * fps + keyBytes / keys / keyEvery);
}
