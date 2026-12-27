/** Codec names that stand for any size, for a small trial. */
const names = { vp9: 'vp09.00.10.08', av1: 'av01.0.04M.08' } as const;

/**
 * Whether this browser's encoder does what a quantizer says. Some report that they do and then ignore it, so it makes
 * a few noisy frames twice, finely and coarsely, and compares the sizes.
 */
export async function obeysQuantizer(kind: keyof typeof names): Promise<boolean> {
  try { const [fine, coarse] = [await trial(kind, 60), await trial(kind, 220)]; return coarse > 0 && fine > coarse * 2; } catch { return false; }
}
async function trial(kind: keyof typeof names, quantizer: number): Promise<number> {
  const size = 128, config: VideoEncoderConfig = { codec: names[kind], width: size, height: size, framerate: 30, bitrateMode: 'quantizer' };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) return 0;
  let bytes = 0, failed = false;
  const encoder = new VideoEncoder({ output: (c) => { bytes += c.byteLength; }, error: () => { failed = true; } }), ctx = new OffscreenCanvas(size, size).getContext('2d')!;
  encoder.configure(config);
  for (let n = 0, seed = 1; n < 3; n++) {
    const image = ctx.createImageData(size, size);
    for (let i = 0; i < image.data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; image.data[i] = i % 4 === 3 ? 255 : seed >>> 24; }
    ctx.putImageData(image, 0, 0);
    const frame = new VideoFrame(ctx.canvas, { timestamp: n * 33_333 });
    encoder.encode(frame, { keyFrame: !n, [kind]: { quantizer } } as VideoEncoderEncodeOptions);
    frame.close();
  }
  await Promise.race([encoder.flush(), new Promise((_, no) => setTimeout(() => no(new Error()), 3000))]);
  encoder.close();
  return failed ? 0 : bytes;
}
