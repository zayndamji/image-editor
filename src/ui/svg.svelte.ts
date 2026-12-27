import { LARGEST_SVG, type editSvg, type SvgEdits } from '../lib/svg';
import SvgWorker from '../engine/svg-worker?worker&inline';

type Made = ReturnType<typeof editSvg>;

/** The SVG being changed: the changes asked for, and the file they make. */
class Svg {
  id = $state.raw<string | null>(null);
  edits = $state.raw<SvgEdits>({});
  made = $state.raw<Made | null>(null);
  note = $state('');
  private text = '';
  private worker: Worker | null = null;
  private asked = 0;

  async open(id: string, file: Blob) {
    if (this.id === id) return;
    this.close();
    this.id = id;
    if (file.size > LARGEST_SVG) return void (this.note = 'This SVG is larger than 10 MB, which is too large to edit here.');
    const text = await file.text();
    if (this.id !== id) return;
    this.text = text;
    this.run();
  }
  set(change: SvgEdits) {
    this.edits = { ...this.edits, ...change };
    this.run();
  }
  reset() {
    this.edits = {};
    this.run();
  }
  close() {
    this.worker?.terminate();
    this.worker = null;
    this.id = null;
    this.text = this.note = '';
    this.edits = {};
    this.made = null;
  }
  private run() {
    if (!this.text) return;
    if (!this.worker) {
      this.worker = new SvgWorker();
      this.worker.onmessage = ({ data }) => {
        if (data.id !== this.asked) return;
        this.note = data.error ?? '';
        this.made = data.made ?? null;
      };
    }
    this.worker.postMessage({ id: ++this.asked, text: this.text, edits: $state.snapshot(this.edits) });
  }
}
export const svg = new Svg();
