import { guessKind, type TextKind } from '../lib/formats';
import { decodeText, encodeText, lineRange, type Eol } from '../lib/text';
import { download } from './store.svelte';

export type TextTool = 'find' | 'case' | 'lines' | 'encode' | 'filler' | 'format' | 'markdown' | 'compare' | 'view' | 'draft' | 'details' | 'file';
interface Step { text: string; from: number; to: number }
/** Undo keeps whole copies, so long texts keep fewer of them. */
const mostKept = 4e7;

export class TextFile {
  readonly id: string;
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
  /** The kind picked for Check and format, or nothing to go by the file. */
  kind = $state<TextKind | null>(null);
  /** Stands in while nothing is open, so that the tools can be set already. */
  blank = false;
  /** Whether this CSV text is shown as a table. */
  table = $state(false);
  /** For Compare: the id of another open text, or nothing for the pasted one. */
  against = $state('');
  pasted = $state.raw('');
  /** `unsaved` marks a text that is in no file yet, such as a restored draft. */
  constructor(name: string, text: string, eol: Eol, id: string = crypto.randomUUID(), unsaved = false) {
    this.id = id;
    this.name = name;
    this.text = text;
    this.eol = eol;
    this.saved = { text: unsaved ? '' : text, name, eol };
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
  get hasSelection() { return this.selection.to > this.selection.from; }
  /** Runs a tool on the selection, or on everything when nothing is selected. `whole` widens to whole lines. */
  change(run: (t: string) => string, whole = false) {
    const { from, to } = this.selection, chosen = this.hasSelection;
    const [a, b] = !chosen ? [0, this.text.length] : whole ? lineRange(this.text, from, to) : [from, to], made = run(this.text.slice(a, b));
    this.replace(this.text.slice(0, a) + made + this.text.slice(b), a, chosen ? a + made.length : a);
  }
  /** Puts text at the cursor, or over the selection. */
  insert(part: string) {
    const { from, to } = this.selection;
    this.replace(this.text.slice(0, from) + part + this.text.slice(to), from + part.length, from + part.length);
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

const standIn = () => Object.assign(new TextFile('', '', '\n'), { blank: true });

class Texts {
  items = $state.raw<TextFile[]>([]);
  chosen = $state.raw<TextFile | null>(null);
  blank = $state.raw(standIn());
  /** What the tools show: the text on screen, or the stand-in. */
  get subject() { return this.chosen ?? this.blank; }
  tool = $state<TextTool>('find');
  /** What Find has found, to mark in the text. `at` is the selected one, or -1. */
  marks = $state.raw<{ file: TextFile; query: string; list: [number, number][]; at: number } | null>(null);
  ignoreSpaces = $state(false);
  numbers = $state(false);
  colors = $state(false);
  /** What the Markdown tool shows. Phones start with the preview alone, which has no room to share. */
  view = $state<'both' | 'preview' | 'text'>(matchMedia('(max-width: 800px)').matches ? 'preview' : 'both');
  /** What was set with nothing open goes to the first text. */
  private take(file: TextFile) {
    const plan = this.blank;
    this.blank = standIn();
    file.kind = plan.kind;
    file.pasted = plan.pasted;
    file.table = plan.table && (plan.kind ?? guessKind(file.name, file.text.slice(0, 1000))) === 'csv';
    if (plan.name.trim()) file.name = plan.name;
    if (plan.eol !== '\n') file.eol = plan.eol;
  }
  private add(file: TextFile, show: boolean) {
    if (!this.items.length) this.take(file);
    this.items = [...this.items, file];
    if (!this.chosen || show) this.chosen = file;
  }
  restore(file: TextFile) { this.add(file, false); }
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
