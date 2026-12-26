export interface JoinOptions { layout: 'row' | 'column' | 'grid' | 'animation'; gap: number; columns: number; background: string | null; delay: number }
type Size = { w: number; h: number };
type Box = Size & { x: number; y: number };

/** Where each image goes. Images are only made smaller, never enlarged. `gap` is a percentage of the smallest side. */
export function arrange(sizes: Size[], o: Pick<JoinOptions, 'layout' | 'gap' | 'columns'>): Size & { boxes: Box[] } {
  if (o.layout === 'row' || o.layout === 'column') {
    // A column is a row lying on its side.
    const row = o.layout === 'row', s = row ? sizes : sizes.map(({ w, h }) => ({ w: h, h: w }));
    const h = Math.min(...s.map((i) => i.h)), scaled = s.map((i) => (i.w * h) / i.h), gap = (o.gap / 100) * h;
    const k = limit(scaled.reduce((a, b) => a + b, 0) + gap * (s.length + 1), h + gap * 2);
    const H = Math.max(1, Math.round(h * k)), g = Math.round(gap * k);
    let x = g;
    const boxes = scaled.map((w) => { const b = { x, y: g, w: Math.max(1, Math.round(w * k)), h: H }; x += b.w + g; return b; });
    return row ? { w: x, h: H + g * 2, boxes } : { w: H + g * 2, h: x, boxes: boxes.map((b) => ({ x: b.y, y: b.x, w: b.h, h: b.w })) };
  }
  const columns = o.layout === 'animation' ? 1 : Math.max(1, Math.min(o.columns, sizes.length));
  const rows = o.layout === 'animation' ? 1 : Math.ceil(sizes.length / columns);
  const first = o.layout === 'animation' ? sizes.slice(0, 1) : sizes;
  const cw = Math.max(...first.map((i) => i.w)), ch = Math.max(...first.map((i) => i.h)), gap = o.layout === 'animation' ? 0 : (o.gap / 100) * Math.min(cw, ch);
  const k = o.layout === 'animation' ? Math.min(1, 1000 / Math.max(cw, ch)) : limit(columns * cw + (columns + 1) * gap, rows * ch + (rows + 1) * gap);
  const W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k)), g = Math.round(gap * k);
  const boxes = sizes.map((i, n) => {
    const fit = Math.min(1, W / i.w, H / i.h), w = Math.max(1, Math.round(i.w * fit)), h = Math.max(1, Math.round(i.h * fit));
    const col = n % columns, r = o.layout === 'animation' ? 0 : Math.floor(n / columns);
    return { x: g + col * (W + g) + Math.floor((W - w) / 2), y: g + r * (H + g) + Math.floor((H - h) / 2), w, h };
  });
  return { w: columns * (W + g) + g, h: rows * (H + g) + g, boxes };
}

const limit = (w: number, h: number) => Math.min(1, 15900 / Math.max(w, h), Math.sqrt(99e6 / (w * h)));
