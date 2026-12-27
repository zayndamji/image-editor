/**
 * Writes a small PSD by hand, from Adobe's description of the format, so that reading it is checked against
 * something other than the library that reads it.
 */
export interface MadeLayer { name: string; left: number; top: number; w: number; h: number; rgba: [number, number, number, number]; hidden?: boolean }

export function psdFile(w: number, h: number, composite: [number, number, number], layers: MadeLayer[]): Buffer {
  const u8 = (v: number) => Buffer.from([v]);
  const u16 = (v: number) => { const b = Buffer.alloc(2); b.writeInt16BE(v); return b; };
  const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeInt32BE(v); return b; };
  const head = Buffer.concat([Buffer.from('8BPS'), u16(1), Buffer.alloc(6), u16(3), u32(h), u32(w), u16(8), u16(3)]);
  const records = layers.map((l) => {
    const channels = [0, 1, 2, -1].map((id) => Buffer.concat([u16(id), u32(2 + l.w * l.h)]));
    const name = Buffer.concat([u8(l.name.length), Buffer.from(l.name, 'latin1')]);
    const extra = Buffer.concat([u32(0), u32(0), name, Buffer.alloc((4 - (name.length % 4)) % 4)]);
    return Buffer.concat([u32(l.top), u32(l.left), u32(l.top + l.h), u32(l.left + l.w), u16(4), ...channels, Buffer.from('8BIMnorm'), u8(255), u8(0), u8(l.hidden ? 2 : 0), u8(0), u32(extra.length), extra]);
  });
  // Each channel: "not compressed", then its bytes.
  const data = layers.map((l) => Buffer.concat([0, 1, 2, 3].map((c) => Buffer.concat([u16(0), Buffer.alloc(l.w * l.h, l.rgba[c])]))));
  let info = Buffer.concat([u16(layers.length), ...records, ...data]);
  if (info.length % 2) info = Buffer.concat([info, u8(0)]);
  const layerSection = layers.length ? Buffer.concat([u32(info.length), info, u32(0)]) : Buffer.alloc(0);
  const whole = Buffer.concat([u16(0), ...composite.map((c) => Buffer.alloc(w * h, c))]);
  return Buffer.concat([head, u32(0), u32(0), u32(layerSection.length), layerSection, whole]);
}
