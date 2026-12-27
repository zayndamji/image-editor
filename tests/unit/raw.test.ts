import { describe, expect, it } from 'vitest';
import { findPreview, withOrientation } from '../../src/lib/raw';

/** The start of a JPEG with this size, then its end: all the parser needs to see. */
const jpeg = (w: number, h: number, sof = 0xc0, extra = 40) => Buffer.from([0xff, 0xd8, 0xff, sof, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, ...new Array(extra).fill(0), 0xff, 0xd9]);
const u16 = (v: number, le: boolean) => { const b = Buffer.alloc(2); if (le) b.writeUInt16LE(v); else b.writeUInt16BE(v); return b; };
const u32 = (v: number, le: boolean) => { const b = Buffer.alloc(4); if (le) b.writeUInt32LE(v); else b.writeUInt32BE(v); return b; };

type Ifd = { tags: [number, number[]][]; subs?: Ifd[]; next?: Ifd };
/** A TIFF file with these directories and data blocks after them. Tag values that start with "@" name a block. */
function tiff(root: Ifd, blocks: Buffer[], le = true, mark = '') {
  const parts: Buffer[] = [Buffer.concat([Buffer.from(le ? 'II' : 'MM'), u16(42, le), u32(16, le), Buffer.from(mark.padEnd(8, '\0'), 'latin1')])];
  let at = 16;
  const offsets = blocks.map((b) => { const o = 2000 + at; at += 0; return o; });
  let pos = 2000;
  for (let i = 0; i < blocks.length; i++) { offsets[i] = pos; pos += blocks[i].length; }
  const area = Buffer.alloc(2000 - 16);
  let free = 0;
  const write = (ifd: Ifd): number => {
    const tags = [...ifd.tags, ...(ifd.subs ? [[330, []] as [number, number[]]] : [])], start = free;
    free += 2 + tags.length * 12 + 4;
    const subs = ifd.subs?.map(write) ?? [], next = ifd.next ? write(ifd.next) : 0;
    u16(tags.length, le).copy(area, start);
    tags.forEach(([tag, raw], i) => {
      const values = tag === 330 ? subs : raw.map((v) => (v < 0 ? offsets[-v - 1] : v)), e = start + 2 + i * 12;
      u16(tag, le).copy(area, e); u16(4, le).copy(area, e + 2); u32(values.length, le).copy(area, e + 4);
      if (values.length === 1) u32(values[0], le).copy(area, e + 8);
      else { u32(free + 16, le).copy(area, e + 8); for (const v of values) { u32(v, le).copy(area, free); free += 4; } }
    });
    u32(next, le).copy(area, start + 2 + tags.length * 12);
    return start + 16;
  };
  write(root);
  return new Blob([Buffer.concat([...parts, area, ...blocks])]);
}
const bytes = async (b: Blob) => Buffer.from(await b.arrayBuffer());

const box = (type: string, ...data: Buffer[]) => { const d = Buffer.concat(data); return Buffer.concat([u32(d.length + 8, false), Buffer.from(type, 'latin1'), d]); };

describe('the preview in a RAW file', () => {
  it('takes the largest ordinary JPEG, not the thumbnail or the sensor data', async () => {
    const small = jpeg(160, 120), big = jpeg(1600, 1200), raw = jpeg(6000, 4000, 0xc3);
    for (const le of [true, false]) {
      // Like a NEF or DNG: a thumbnail, the sensor data, and the preview in directories below the first.
      const file = tiff({ tags: [[274, [6]], [513, [-1]], [514, [small.length]]], subs: [{ tags: [[259, [7]], [273, [-3]], [279, [raw.length]]] }, { tags: [[513, [-2]], [514, [big.length]]] }] }, [small, big, raw], le);
      const found = (await findPreview(file))!;
      expect([found.w, found.h, found.orientation]).toEqual([1600, 1200, 6]);
      expect(await bytes(found.jpeg)).toEqual(big);
    }
  });
  it('finds a preview held as a strip in a later directory, as CR2 and ARW do', async () => {
    const a = jpeg(1728, 1152), b = jpeg(160, 120);
    const file = tiff({ tags: [[259, [6]], [273, [-1]], [279, [a.length]]], next: { tags: [[513, [-2]], [514, [b.length]]] } }, [a, b], true, 'CR');
    expect((await findPreview(file))!.w).toBe(1728);
  });
  it('reads the preview and full JPEG tracks of a CR3', async () => {
    const preview = jpeg(1620, 1080), full = jpeg(6000, 4000);
    const ftyp = box('ftyp', Buffer.from('crx \0\0\0\x01crx isom', 'latin1'));
    const exif = Buffer.from(await tiff({ tags: [[274, [8]]] }, []).arrayBuffer());
    const prvw = box('uuid', Buffer.alloc(16, 1), Buffer.alloc(8), box('PRVW', Buffer.alloc(16), preview));
    const moov = (offset: number) => box('moov', box('uuid', Buffer.alloc(16, 2), box('CMT1', exif)), box('trak', box('mdia', box('minf', box('stbl', box('stsz', Buffer.alloc(4), u32(0, false), u32(1, false), u32(full.length, false)), box('co64', Buffer.alloc(4), u32(1, false), u32(0, false), u32(offset, false)))))));
    const head = ftyp.length + moov(0).length + prvw.length + 8;
    const file = new Blob([ftyp, moov(head), prvw, box('mdat', full)]);
    const found = (await findPreview(file))!;
    expect([found.w, found.h, found.orientation]).toEqual([6000, 4000, 8]);
    expect(await bytes(found.jpeg)).toEqual(full);
    const without = new Blob([ftyp, moov(5e6), prvw]);
    expect((await findPreview(without))!.w).toBe(1620);
  });
  it('gives nothing when there is no preview', async () => {
    expect(await findPreview(tiff({ tags: [[274, [1]]] }, []))).toBeNull();
    expect(await findPreview(new Blob(['not a raw file at all']))).toBeNull();
    expect(await findPreview(new Blob([]))).toBeNull();
  });
  it('survives cut-off files, loops and nonsense', async () => {
    const big = jpeg(1600, 1200), whole = Buffer.from(await tiff({ tags: [[513, [-1]], [514, [big.length]]], subs: [{ tags: [[330, [16, 16]]] }] }, [big]).arrayBuffer());
    for (let n = 0; n < whole.length; n += 13) await findPreview(new Blob([whole.subarray(0, n)]));
    for (let at = 0; at < 200; at++) { const bad = Buffer.from(whole); bad[at] ^= 0xff; await findPreview(new Blob([bad])); }
    const loop = tiff({ tags: [[34665, [16]]], next: { tags: [] } }, []);
    expect(await findPreview(loop)).toBeNull();
  });
});

describe('the orientation of a preview', () => {
  it('is written into a JPEG that does not say it', async () => {
    const plain = jpeg(16, 8), turned = await bytes(await withOrientation(new Blob([plain]), 6));
    expect(turned.subarray(2, 4)).toEqual(Buffer.from([0xff, 0xe1]));
    expect(turned.subarray(6, 10).toString()).toBe('Exif');
    expect(turned.length).toBe(plain.length + 36);
    expect(turned.subarray(turned.length - plain.length + 2)).toEqual(plain.subarray(2));
    expect(await bytes(await withOrientation(new Blob([turned]), 3))).toEqual(turned);
    expect(await bytes(await withOrientation(new Blob([plain]), 1))).toEqual(plain);
  });
});
