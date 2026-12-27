// Where each piece of a block of text goes. No drawing, so the screen and the saved file can share it.

export interface Style { size: number; spacing: number; lineHeight: number; align: 'left' | 'center' | 'right'; curve: number }
/** Text to draw centred on a point, turned by `angle` radians around it. */
export interface Glyph { s: string; x: number; y: number; angle: number }

/**
 * Positions are from the middle of the block. A line stays one piece, which keeps the font's own letter pairs, unless
 * it is spaced out or bent. `curve` is from -100 to 100: up is an arch, down a smile, 100 nearly a full circle.
 * `spacing` and `size` are in pixels, and `measure` gives the width of a piece of text.
 */
export function layoutText(text: string, o: Style, measure: (s: string) => number): { glyphs: Glyph[]; w: number; h: number } {
  const lines = text.split('\n'), letters = o.spacing !== 0 || o.curve !== 0;
  const pieces = lines.map((line) => {
    const parts = letters ? Array.from(line) : [line], widths = parts.map(measure);
    return { parts, widths, width: widths.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 1) * o.spacing };
  });
  const widest = Math.max(1, ...pieces.map((p) => p.width)), step = o.size * o.lineHeight;
  const glyphs: Glyph[] = pieces.flatMap(({ parts, widths, width }, i) => {
    const y = (i - (lines.length - 1) / 2) * step;
    let pen = o.align === 'left' ? -widest / 2 : o.align === 'right' ? widest / 2 - width : -width / 2;
    return parts.map((s, k) => {
      const x = pen + widths[k] / 2;
      pen += widths[k] + o.spacing;
      return { s, x, y, angle: 0 };
    });
  });
  if (!o.curve) return { glyphs, w: widest, h: step * lines.length };

  const sweep = (Math.max(-100, Math.min(100, o.curve)) / 100) * Math.PI * 1.8, radius = widest / sweep;
  const bent = glyphs.map(({ s, x, y }) => {
    // Each line has its own circle, so inner lines are not squeezed together.
    const r = radius - y, angle = x / (r / radius > 0.3 ? r : radius);
    return { s, x: r * Math.sin(angle), y: radius - r * Math.cos(angle), angle };
  });
  const reach = o.size / 2, xs = bent.map((g) => g.x), ys = bent.map((g) => g.y);
  const top = Math.min(...ys), bottom = Math.max(...ys), middle = (top + bottom) / 2;
  return {
    glyphs: bent.map((g) => ({ ...g, y: g.y - middle })),
    w: Math.max(...xs.map(Math.abs)) * 2 + o.size, h: bottom - top + Math.max(step, reach * 2),
  };
}
