/** One picture of a collage. Its middle and size are fractions of the canvas inside the gap; the angle is in degrees. */
export interface Piece { id: string; x: number; y: number; w: number; h: number; angle: number }
/** `gap` and `radius` are percentages, so that a preview and the made picture look alike. */
export interface CollageLook { gap: number; radius: number; background: string | null }

export const templates = [
  { id: 'grid', name: 'Grid' }, { id: 'row', name: 'Side by side' }, { id: 'column', name: 'Stacked' }, { id: 'big', name: 'One large' }, { id: 'scattered', name: 'Scattered' },
] as const;
export type Template = (typeof templates)[number]['id'];

const shapes = { '1:1': 1, '4:5': 4 / 5, '5:4': 5 / 4, '3:4': 3 / 4, '4:3': 4 / 3, '2:3': 2 / 3, '3:2': 3 / 2, '9:16': 9 / 16, '16:9': 16 / 9 };
export type Shape = keyof typeof shapes;
export const shapeNames = Object.keys(shapes) as Shape[];
export function canvasSize(shape: Shape, longest: number) {
  const a = shapes[shape];
  return a >= 1 ? { w: longest, h: Math.round(longest / a) } : { w: Math.round(longest * a), h: longest };
}

const cell = (id: string, left: number, top: number, w: number, h: number): Piece => ({ id, x: left + w / 2, y: top + h / 2, w, h, angle: 0 });

/** Places the pictures, in order, on a canvas whose width divided by its height is `aspect`. */
export function template(name: Template, pictures: { id: string }[], aspect: number): Piece[] {
  const n = pictures.length;
  if (!n) return [];
  if (name === 'row') return pictures.map((p, i) => cell(p.id, i / n, 0, 1 / n, 1));
  if (name === 'column') return pictures.map((p, i) => cell(p.id, 0, i / n, 1, 1 / n));
  if (name === 'big') {
    if (n === 1) return [cell(pictures[0].id, 0, 0, 1, 1)];
    const rest = pictures.slice(1), share = 2 / 3;
    return aspect >= 1
      ? [cell(pictures[0].id, 0, 0, share, 1), ...rest.map((p, i) => cell(p.id, share, i / rest.length, 1 - share, 1 / rest.length))]
      : [cell(pictures[0].id, 0, 0, 1, share), ...rest.map((p, i) => cell(p.id, i / rest.length, share, 1 / rest.length, 1 - share))];
  }
  const columns = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * aspect)))), rows = Math.ceil(n / columns);
  const grid = pictures.map((p, i) => {
    const row = Math.floor(i / columns), inRow = row === rows - 1 ? n - row * columns : columns;
    return cell(p.id, (i % columns) / inRow, row / rows, 1 / inRow, 1 / rows);
  });
  if (name === 'grid') return grid;
  const tilts = [-7, 5, -3, 8, -5, 3];
  return grid.map((p, i) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.85, y: 0.5 + (p.y - 0.5) * 0.85, w: p.w * 0.9, h: p.h * 0.9, angle: tilts[i % tilts.length] }));
}

/** Where a picture is on a canvas of W by H pixels: its middle and size. `g` is the gap in pixels. */
export function box(p: Piece, W: number, H: number, g: number) {
  return { x: g / 2 + p.x * (W - g), y: g / 2 + p.y * (H - g), w: Math.max(1, p.w * (W - g) - g), h: Math.max(1, p.h * (H - g) - g) };
}
export const gapPixels = (gap: number, W: number, H: number) => (gap / 100) * Math.min(W, H);

const within = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
/** Moved by pixels of the canvas. The middle stays on it, so a picture can always be taken hold of. */
export function move(p: Piece, dx: number, dy: number, W: number, H: number, g: number): Piece {
  return { ...p, x: within(p.x + dx / (W - g), 0, 1), y: within(p.y + dy / (H - g), 0, 1) };
}
/** Resized so that a corner follows the pointer, given as pixels from the picture's middle. */
export function resizeTo(p: Piece, dx: number, dy: number, W: number, H: number, g: number): Piece {
  const a = (-p.angle * Math.PI) / 180, x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a);
  const side = (half: number, all: number) => within((Math.round(Math.abs(half) * 2e3) / 1e3 + g) / (all - g), 0.05, 2);
  return { ...p, w: side(x, W), h: side(y, H) };
}
/** The angle for a handle above the picture that is dragged to here, settling on right angles. */
export function angleTo(dx: number, dy: number): number {
  const a = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI), square = Math.round(a / 90) * 90;
  return (Math.abs(a - square) <= 3 ? square : a) + 0;
}

export interface Drawn { image: CanvasImageSource; width: number; height: number }
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function drawBackground(ctx: Context, W: number, H: number, { background }: CollageLook) {
  ctx.clearRect(0, 0, W, H);
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, W, H); }
}
/** Draws one picture into its box, cutting off what does not fit the box's shape. */
export function drawPiece(ctx: Context, p: Piece, { image, width, height }: Drawn, W: number, H: number, look: CollageLook) {
  const b = box(p, W, H, gapPixels(look.gap, W, H));
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate((p.angle * Math.PI) / 180);
  ctx.beginPath();
  ctx.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, (look.radius / 100) * Math.min(b.w, b.h));
  ctx.clip();
  const k = Math.max(b.w / width, b.h / height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, -(width * k) / 2, -(height * k) / 2, width * k, height * k);
  ctx.restore();
}
