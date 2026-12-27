import type { Reader } from '../engine/pdf-read';
import { shownSize } from '../lib/pdf-marks';
import { pictureDiff } from '../lib/picture-diff';
import { pdfs, type PdfFile } from './pdfs.svelte';

/** Compares two open PDFs, by their words or by how their pages look. Everything is let go when the tool is left. */
export class PdfComparison {
  how = $state<'words' | 'pages'>('words');
  words = $state.raw<[string, string] | null>(null);
  /** Neither has any, as with scanned pages, so only their looks can be compared. */
  wordless = $state(false);
  /** Pages, from 0, that look different, and how many have been looked at. */
  differ = $state.raw<number[]>([]);
  checked = $state(0);
  page = $state(0);
  error = $state('');
  private open: { reader: Reader; close: () => void }[] = [];
  private closed = false;
  pages = $state(0);
  ready = $state(false);
  constructor(readonly first: PdfFile, readonly second: PdfFile) { void this.start(); }

  private async start() {
    try {
      for (const file of [this.first, this.second]) {
        const view = await pdfs.asSaved(file);
        if (this.closed) return view.close();
        this.open.push(view);
      }
      this.pages = Math.max(...this.open.map((o) => o.reader.pages.length));
      this.ready = true;
      const texts: string[] = [];
      for (const { reader } of this.open) {
        let all = '';
        for (let i = 0; i < reader.pages.length && !this.closed; i++) all += `${(await reader.text(i)).trim()}\n`;
        texts.push(all);
      }
      if (this.closed) return;
      this.words = [texts[0], texts[1]];
      if (texts.every((t) => !t.trim())) { this.wordless = true; this.how = 'pages'; }
      for (let i = 0; i < this.pages && !this.closed; i++) {
        const { count } = await this.draw(i, 700);
        if (this.closed) return;
        if (count) { if (!this.differ.length) this.page = i; this.differ = [...this.differ, i]; }
        this.checked = i + 1;
      }
    } catch (e) { if (!this.closed) this.error = `These could not be compared. ${e instanceof Error ? e.message : ''}`; }
  }
  /** A page of both, over each other. A page that only one has is compared with an empty one. */
  async draw(index: number, longest: number): Promise<{ picture: ImageData; count: number }> {
    const sizes = this.open.map(({ reader }) => { const p = reader.pages[index]; return p ? shownSize(p.box, p.rotate) : null; });
    const w = Math.max(...sizes.map((s) => s?.[0] ?? 0)), h = Math.max(...sizes.map((s) => s?.[1] ?? 0)), scale = Math.min(4, longest / Math.max(w, h));
    const size = { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
    const seen = await Promise.all(this.open.map(async ({ reader }) => {
      const sheet = new OffscreenCanvas(size.w, size.h).getContext('2d', { willReadFrequently: true })!;
      sheet.fillStyle = '#fff';
      sheet.fillRect(0, 0, size.w, size.h);
      if (reader.pages[index]) {
        const one = new OffscreenCanvas(1, 1);
        await reader.draw(index, one, scale).done;
        sheet.drawImage(one, 0, 0);
      }
      return sheet.getImageData(0, 0, size.w, size.h).data;
    }));
    const { data, count } = pictureDiff(seen[0], seen[1]);
    const missing = this.open.some(({ reader }) => !reader.pages[index]);
    return { picture: new ImageData(data, size.w, size.h), count: missing ? Math.max(1, count) : count };
  }
  /** The next or previous page that differs. */
  step(by: 1 | -1) {
    const next = by > 0 ? this.differ.find((p) => p > this.page) : this.differ.findLast((p) => p < this.page);
    if (next !== undefined) this.page = next;
  }
  close() { this.closed = true; for (const o of this.open) o.close(); this.open = []; this.ready = false; }
}
/** The comparison on screen. */
export const comparing = $state<{ now: PdfComparison | null; how: 'words' | 'pages' }>({ now: null, how: 'words' });
