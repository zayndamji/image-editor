import { canvasSize, template, type CollageLook, type Piece, type Shape, type Template } from '../lib/collage';

/** The collage being arranged. Only places and settings: the pictures stay with their files. */
class Collage {
  template = $state<Template>('grid');
  shape = $state<Shape>('1:1');
  longest = $state(2400);
  gap = $state(2);
  radius = $state(0);
  background = $state<string | null>('#ffffff');
  /** Open images that are left out. */
  skip = $state.raw<string[]>([]);
  pieces = $state.raw<Piece[]>([]);
  chosen = $state<string | null>(null);
  past = $state.raw<{ pieces: Piece[]; skip: string[] }[]>([]);
  private arranged = false;
  private last = { label: '', at: 0 };

  get size() { return canvasSize(this.shape, this.longest); }
  get look(): CollageLook { return { gap: this.gap, radius: this.radius, background: this.background }; }
  private lay(ids: string[]) { const { w, h } = this.size; return template(this.template, ids.map((id) => ({ id })), w / h); }

  /** Keeps a place for every picture that takes part. Places set by hand stay until the pictures change. */
  match(ids: string[]) {
    if (ids.length === this.pieces.length && ids.every((id) => this.pieces.some((p) => p.id === id))) return;
    this.pieces = this.lay(ids);
    this.past = [];
    this.arranged = false;
  }
  use(name: Template) {
    this.template = name;
    this.remember('template');
    this.pieces = this.lay(this.pieces.map((p) => p.id));
    this.arranged = false;
  }
  reshape(shape: Shape) {
    this.shape = shape;
    if (!this.arranged) this.pieces = this.lay(this.pieces.map((p) => p.id));
  }
  /** Quick repeats of one label undo as one step. */
  remember(label: string) {
    const now = Date.now();
    if (label !== this.last.label || now - this.last.at > 800) this.past = [...this.past.slice(-99), { pieces: this.pieces, skip: this.skip }];
    this.last = { label, at: now };
  }
  set(next: Piece) {
    this.arranged = true;
    this.pieces = this.pieces.map((p) => (p.id === next.id ? next : p));
  }
  change(label: string, next: Piece) { this.remember(`${label}-${next.id}`); this.set(next); }
  front(id: string) {
    this.remember('front');
    this.arranged = true;
    this.pieces = [...this.pieces.filter((p) => p.id !== id), ...this.pieces.filter((p) => p.id === id)];
  }
  /** Takes a picture out of the collage. Its file stays open. */
  leave(id: string) {
    this.remember('leave');
    this.skip = [...this.skip, id];
    this.pieces = this.pieces.filter((p) => p.id !== id);
    this.chosen = null;
  }
  undo() {
    const was = this.past.at(-1);
    if (!was) return;
    this.pieces = was.pieces;
    this.skip = was.skip;
    this.past = this.past.slice(0, -1);
    this.last = { label: '', at: 0 };
  }
}
export const collage = new Collage();
