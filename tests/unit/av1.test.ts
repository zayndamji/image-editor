import { describe, expect, it } from 'vitest';
import { rgbToI420 } from '../../src/engine/av1/i420';
import { frameBytes, ordered, pieceFrames, queueFrames, workerCount } from '../../src/engine/av1/plan';
import { Av1Encoder, type EncoderWorker } from '../../src/engine/av1/scheduler';
import type { Av1Packet, FromEncoder, ToEncoder } from '../../src/engine/av1/types';

describe('sharing a video between encoders', () => {
  it('leaves a core free, and uses fewer workers for large pictures', () => {
    expect(workerCount(4, 1280, 720)).toBe(3);
    expect(workerCount(32, 320, 180)).toBe(8);
    expect(workerCount(32, 1920, 1080)).toBe(3);
    expect(workerCount(32, 3840, 2160)).toBe(1);
    expect(workerCount(1, 640, 360)).toBe(1);
  });
  it('cuts pieces of four seconds, and shorter ones for a short video, but never under two', () => {
    expect(pieceFrames(30, 3)).toBe(120);
    expect(pieceFrames(30, 3, 3000)).toBe(120);
    expect(pieceFrames(30, 3, 300)).toBe(100);
    expect(pieceFrames(30, 3, 90)).toBe(60);
    expect(pieceFrames(30, 1, 90)).toBe(120);
  });
  it('keeps the waiting frames within a memory limit, but keeps every worker fed', () => {
    expect(queueFrames(1920, 1080, 3)).toBe(128);
    expect(queueFrames(3840, 2160, 8)).toBe(32);
  });
  it('sends packets out in the order of the video, whatever order the pieces finish in', () => {
    const out: string[] = [], order = ordered<string>((s) => out.push(s));
    order.add(1, 'b1');
    order.add(2, 'c1');
    order.add(0, 'a1');
    expect(out).toEqual(['a1']);
    order.done(2);
    order.add(1, 'b2');
    order.add(0, 'a2');
    expect(out).toEqual(['a1', 'a2']);
    order.done(0);
    expect(out).toEqual(['a1', 'a2', 'b1', 'b2']);
    order.add(1, 'b3');
    order.done(1);
    expect(out).toEqual(['a1', 'a2', 'b1', 'b2', 'b3', 'c1']);
  });
});

/** Answers as the real worker does, after a random wait. Each packet holds the first byte of its frame. */
function fake(log: { started: number; stopped: number; most: number; live: number }, silent = false): EncoderWorker {
  let count = 0, over = false, last = Promise.resolve();
  log.started++;
  log.most = Math.max(log.most, ++log.live);
  const worker: EncoderWorker = {
    onmessage: null, onerror: null,
    terminate() { if (!over) { over = true; log.stopped++; log.live--; } },
    postMessage(m: ToEncoder) {
      last = last.then(async () => {
        await new Promise((ok) => setTimeout(ok, Math.random() * 3));
        if (over || silent) return;
        const answer = (data: FromEncoder) => worker.onmessage?.({ data } as MessageEvent<FromEncoder>);
        if (m.type === 'frame') {
          answer({ type: 'took' });
          answer({ type: 'packet', data: new Uint8Array([new Uint8Array(m.data)[0]]).buffer, index: count++, key: count === 1 });
        } else if (m.type === 'end') answer({ type: 'done' });
      });
    },
  };
  return worker;
}
const config = { width: 4, height: 4, fps: 30, preset: 8, crf: 40, color: { primaries: 1, transfer: 1, matrix: 1, fullRange: false } };
const wasm = {} as WebAssembly.Module;
const frame = (n: number) => new Uint8Array(frameBytes(4, 4)).fill(n % 256);

describe('the scheduler', () => {
  it('gives packets in order with their times, on no more workers than planned', async () => {
    const log = { started: 0, stopped: 0, most: 0, live: 0 }, out: Av1Packet[] = [];
    let done = 0;
    const encoder = new Av1Encoder({ config, wasm, cores: 4, spawn: () => fake(log), packet: (p) => out.push(p), progress: (n) => { done = n; } });
    for (let i = 0; i < 1000; i++) await encoder.add(frame(i), i * 10, 10);
    await encoder.finish();
    expect(out.map((p) => p.timestamp)).toEqual(Array.from({ length: 1000 }, (_, i) => i * 10));
    expect(out.map((p) => p.data[0])).toEqual(Array.from({ length: 1000 }, (_, i) => i % 256));
    expect(out.flatMap((p, i) => (p.key ? [i] : []))).toEqual([0, 120, 240, 360, 480, 600, 720, 840, 960]);
    expect(done).toBe(1000);
    expect(log).toEqual({ started: 9, stopped: 9, most: 3, live: 0 });
  });
  it('waits instead of queueing without end, and stops every worker at once when closed', async () => {
    const log = { started: 0, stopped: 0, most: 0, live: 0 };
    const encoder = new Av1Encoder({ config, wasm, cores: 4, spawn: () => fake(log, true), packet: () => {} });
    let taken = 0;
    const feed = (async () => { for (let i = 0; i < 100_000_000; i++) { await encoder.add(frame(i), i, 1); taken++; } })();
    const failed = expect(feed).rejects.toThrow('closed');
    await new Promise((ok) => setTimeout(ok, 30));
    // The queue holds as many tiny frames as `queueFrames` allows, but no piece beyond the workers there are.
    expect(taken).toBeLessThanOrEqual(3 * 120);
    encoder.close();
    await failed;
    expect(log.live).toBe(0);
    await expect(encoder.finish()).rejects.toThrow('closed');
  });
  it('rejects a frame of the wrong size', async () => {
    const encoder = new Av1Encoder({ config, wasm, cores: 2, spawn: () => fake({ started: 0, stopped: 0, most: 0, live: 0 }), packet: () => {} });
    await expect(encoder.add(new Uint8Array(3), 0, 1)).rejects.toThrow('wrong size');
  });
});

describe('frames for the encoder', () => {
  it('turns drawn colours into BT.709 with limited range, in either byte order', () => {
    const plane = (r: number, g: number, b: number, blueFirst = false) => [...rgbToI420(new Uint8Array(Array.from({ length: 4 }, () => [r, g, b, 255]).flat()), 2, 2, 8, blueFirst)];
    expect(plane(0, 0, 0)).toEqual([16, 16, 16, 16, 128, 128]);
    expect(plane(255, 255, 255)).toEqual([235, 235, 235, 235, 128, 128]);
    expect(plane(255, 0, 0)).toEqual([63, 63, 63, 63, 102, 240]);
    expect(plane(0, 0, 255, true)).toEqual([63, 63, 63, 63, 102, 240]);
  });
});
