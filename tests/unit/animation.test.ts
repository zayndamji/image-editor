import { describe, expect, it } from 'vitest';
import { unzlibSync } from 'fflate';
import { changedRect, insertFrames, listOf, mergeRepeats, moveFrame, removeFrame, setDelay } from '../../src/lib/animation';
import { apngWriter, encodeApng } from '../../src/lib/apng';
import { muxWebp, webpWriter } from '../../src/lib/webp-anim';
import { pngChunks } from '../../src/lib/png';

const solid = (w: number, h: number, c: number[]) => new Uint8ClampedArray(Array.from({ length: w * h }, () => c).flat());
const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint32(at);
const u24 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);

describe('the list of frames', () => {
  const list = listOf(null, 3);
  it('starts as the frames of the file', () => {
    expect(list).toEqual([{ at: 0 }, { at: 1 }, { at: 2 }]);
    expect(listOf([{ at: 2 }, { at: 7 }], 3)).toEqual([{ at: 2 }]);
  });
  it('removes, moves, times and adds without changing the old list', () => {
    expect(removeFrame(list, 1).map((f) => f.at)).toEqual([0, 2]);
    expect(removeFrame([{ at: 0 }], 0)).toEqual([{ at: 0 }]); // one frame always stays
    expect(moveFrame(list, 0, 1).map((f) => f.at)).toEqual([1, 0, 2]);
    expect(moveFrame(list, 0, -1)).toBe(list);
    expect(setDelay(list, 1, 250)[1]).toEqual({ at: 1, delay: 250 });
    expect(setDelay(list, -1, 40).every((f) => f.delay === 40)).toBe(true);
    expect(insertFrames(list, 1, [{ at: 0 }]).map((f) => f.at)).toEqual([0, 1, 0, 2]);
    expect(list.map((f) => f.at)).toEqual([0, 1, 2]);
  });
  it('joins frames that repeat the one before and adds their times', () => {
    const a = solid(2, 2, [1, 2, 3, 255]), b = solid(2, 2, [9, 9, 9, 255]);
    const out = mergeRepeats([{ data: a, delay: 100 }, { data: a.slice(), delay: 50 }, { data: b, delay: 70 }, { data: a, delay: 20 }]);
    expect(out.map((f) => f.delay)).toEqual([150, 70, 20]);
  });
  it('finds the part of a frame that changed, from an even corner', () => {
    const a = solid(6, 4, [0, 0, 0, 255]), b = a.slice();
    expect(changedRect(a, b, 6, 4)).toBeNull();
    b[(3 * 6 + 3) * 4] = 9;
    expect(changedRect(a, b, 6, 4)).toEqual({ x: 2, y: 2, w: 2, h: 2 });
  });
});

describe('APNG', () => {
  const red = solid(4, 2, [255, 0, 0, 255]), green = red.slice();
  green.set([0, 255, 0, 255], 5 * 4);
  const read = (png: Uint8Array) => pngChunks(png).map((c) => ({ type: c.type, body: png.subarray(c.start + 8, c.end - 4) }));

  it('writes exact truecolor frames with their times and loop count', () => {
    const chunks = read(encodeApng([{ data: red, delay: 100 }, { data: green, delay: 250 }], 4, 2, { loops: 3 }));
    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'acTL', 'fcTL', 'IDAT', 'fcTL', 'fdAT', 'IEND']);
    expect([u32(chunks[1].body, 0), u32(chunks[1].body, 4)]).toEqual([2, 3]);
    const second = chunks[4].body;
    expect([u32(second, 4), u32(second, 8), u32(second, 12), u32(second, 16)]).toEqual([2, 2, 0, 0]); // changed part only, at even x and y
    expect([second[20] * 256 + second[21], second[22] * 256 + second[23]]).toEqual([250, 1000]);
    expect(unzlibSync(chunks[3].body).length).toBe((4 * 3 + 1) * 2); // no alpha, so RGB
  });
  it('uses one palette for all frames when colors are few', () => {
    const clear = solid(4, 2, [0, 0, 0, 0]);
    const chunks = read(encodeApng([{ data: red, delay: 10 }, { data: clear, delay: 10 }], 4, 2, { colors: 4 }));
    expect(chunks[0].body[9]).toBe(3);
    expect(chunks.map((c) => c.type)).toContain('tRNS');
  });
  it('keeps every frame, even one that changes nothing', () => {
    const w = apngWriter(4, 2, { alpha: false });
    w.add(red, 10);
    w.add(red.slice(), 10);
    expect(read(w.finish(0)).filter((c) => c.type === 'fcTL')).toHaveLength(2);
  });
});

/** A still WebP as libwebp would write it, holding one image chunk. */
const still = (id: string, body: number[]) => {
  const out = new Uint8Array(20 + body.length + (body.length & 1));
  out.set([...'RIFF'].map((c) => c.charCodeAt(0)));
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  out.set([...`WEBP${id}`].map((c) => c.charCodeAt(0)), 8);
  new DataView(out.buffer).setUint32(16, body.length, true);
  out.set(body, 20);
  return out;
};
const riff = (b: Uint8Array) => {
  const list: { id: string; body: Uint8Array }[] = [];
  for (let at = 12; at + 8 <= b.length; ) {
    const size = new DataView(b.buffer, b.byteOffset).getUint32(at + 4, true);
    list.push({ id: String.fromCharCode(...b.subarray(at, at + 4)), body: b.subarray(at + 8, at + 8 + size) });
    at += 8 + size + (size & 1);
  }
  return list;
};

describe('animated WebP', () => {
  it('wraps still pictures into frames', () => {
    const out = muxWebp([{ webp: still('VP8 ', [1, 2, 3]), x: 0, y: 0, w: 10, h: 8, delay: 120 }, { webp: still('VP8L', [4, 5]), x: 2, y: 4, w: 4, h: 2, delay: 40 }], 10, 8, 2, true);
    expect(new DataView(out.buffer).getUint32(4, true)).toBe(out.length - 8);
    const [head, anim, a, b] = riff(out);
    expect([head.id, anim.id, a.id, b.id]).toEqual(['VP8X', 'ANIM', 'ANMF', 'ANMF']);
    expect([head.body[0], u24(head.body, 4) + 1, u24(head.body, 7) + 1]).toEqual([0x12, 10, 8]);
    expect(anim.body[4] + anim.body[5] * 256).toBe(2);
    expect([u24(b.body, 0) * 2, u24(b.body, 3) * 2, u24(b.body, 6) + 1, u24(b.body, 9) + 1, u24(b.body, 12), b.body[15]]).toEqual([2, 4, 4, 2, 40, 2]);
    expect(String.fromCharCode(...b.body.subarray(16, 20))).toBe('VP8L');
  });
  it('encodes only what changed, frame by frame', async () => {
    const sizes: number[][] = [], a = solid(8, 8, [0, 0, 0, 255]), b = a.slice();
    b.set([5, 5, 5, 255], (7 * 8 + 7) * 4);
    const writer = webpWriter(8, 8, async (data, w, h) => { sizes.push([w, h, data.length]); return still('VP8 ', [1]); });
    await writer.add(a, 10);
    await writer.add(b, 10);
    await writer.add(b.slice(), 10);
    expect(sizes).toEqual([[8, 8, 256], [2, 2, 16], [1, 1, 4]]);
    expect(riff(writer.finish(0)).filter((c) => c.id === 'ANMF')).toHaveLength(3);
  });
});
