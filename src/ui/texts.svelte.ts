import { decodeText, encodeText, type Eol } from '../lib/text';
import { download } from './store.svelte';

export type TextTool = 'find' | 'case' | 'lines' | 'details' | 'file';
interface Step { text: string; from: number; to: number }
/** Undo keeps whole copies, so long texts keep fewer of them. */
const mostKept = 4e7;

export class TextFile {
  readonly id = crypto.randomUUID();
  text = $state.raw('');
  name = $state('');
  eol = $state<Eol>('\n');
  selection = $state.raw({ from: 0, to: 0 });
  private saved = $state.raw({ text: '', name: '', eol: '\n' as Eol });
  private past = $state.raw<Step[]>([]);
  private future = $state.raw<Step[]>([]);
  private last = { at: 0, kind: '' };
  /** Counts up when the text was changed by a tool, so the text box moves its cursor. */
  moved = $state(0);
  constructor(name: string, text: string, eol: Eol) {
    this.name = name;
    this.text = text;
    this.eol = eol;
    this.saved = { text, name, eol };
  }
  get changed() { const s = this.saved; return this.text !== s.text || this.name !== s.name || this.eol !== s.eol; }
  get size() { return encodeText(this.text, this.eol).length; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  private get step(): Step { return { text: this.text, ...this.selection }; }
  private remember() {
    const most = Math.max(2, Math.min(300, Math.floor(mostKept / (this.text.length + 1))));
    this.past = [...this.past.slice(1 - most), this.step];
    this.future = [];
  }
  /** Typing. Quick typing of one kind undoes as one step. */
  type(text: string, kind: string, from: number, to: number) {
    const now = Date.now();
    if (kind !== this.last.kind || now - this.last.at > 1000 || !this.past.length) this.remember(); else this.future = [];
    this.last = { at: now, kind };
    this.text = text;
    this.selection = { from, to };
  }
  /** A change made by a tool, which selects the part it changed. */
  replace(text: string, from: number, to: number) {
    this.last = { at: 0, kind: '' };
    if (text !== this.text) { this.remember(); this.text = text; }
    this.select(from, to);
  }
  select(from: number, to: number) { this.selection = { from, to }; this.moved++; }
  private go(from: 'past' | 'future', to: 'past' | 'future') {
    const step = this[from].at(-1);
    if (!step) return;
    this[to] = [...this[to], this.step];
    this[from] = this[from].slice(0, -1);
    this.last = { at: 0, kind: '' };
    this.text = step.text;
    this.select(step.from, step.to);
  }
  undo() { this.go('past', 'future'); }
  redo() { this.go('future', 'past'); }
  save() {
    const name = this.name.trim() || 'untitled.txt', url = URL.createObjectURL(new Blob([encodeText(this.text, this.eol)], { type: 'text/plain' }));
    download(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    this.name = name;
    this.saved = { text: this.text, name, eol: this.eol };
  }
}

class Texts {
  items = $state.raw<TextFile[]>([]);
  chosen = $state.raw<TextFile | null>(null);
  tool = $state<TextTool>('find');
  private add(file: TextFile, show: boolean) {
    this.items = [...this.items, file];
    if (!this.chosen || show) this.chosen = file;
  }
  create() {
    const used = this.items.map((i) => i.name);
    let name = 'untitled.txt';
    for (let n = 2; used.includes(name); n++) name = `untitled-${n}.txt`;
    this.add(new TextFile(name, '', '\n'), true);
  }
  /** Opens one file. Returns what went wrong, or nothing. */
  async open(file: File, show: boolean): Promise<string> {
    if (file.size > 1e7) return `${file.name} is too large for the text editor, which opens files up to 10 MB.`;
    const read = decodeText(new Uint8Array(await file.arrayBuffer()));
    if (!read) return `${file.name} is not a file this editor can open.`;
    this.add(new TextFile(file.name || 'pasted.txt', read.text, read.eol), show);
    return '';
  }
  remove(file: TextFile) {
    const at = this.items.indexOf(file);
    if (file === this.chosen) this.chosen = this.items[at + 1] ?? this.items[at - 1] ?? null;
    this.items = this.items.filter((i) => i !== file);
  }
  undo() { this.chosen?.undo(); }
  redo() { this.chosen?.redo(); }
  save() { this.chosen?.save(); }
}
export const texts = new Texts();
