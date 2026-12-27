/** Keeps unsaved texts on this device, only when the person turns it on. */
import { packDraft, unpackDraft } from '../lib/draft';
import { TextFile, texts } from './texts.svelte';

const setting = 'draft-on', prefix = 'draft:';
const stored = () => Object.keys(localStorage).filter((k) => k.startsWith(prefix));

class DraftKeeper {
  on = $state(false);
  /** Why the newest text could not be kept, or nothing. */
  problem = $state('');
  /** Only these are removed when their text closes, so another window's drafts stay. */
  private mine = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private paused = false;

  start() {
    try { this.on = localStorage.getItem(setting) === '1'; } catch { return; }
    if (this.on) this.restore();
    $effect.root(() => {
      $effect(() => {
        for (const f of texts.items) void [f.text, f.name, f.eol, f.changed];
        if (!this.on) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.flush(), 300);
      });
    });
  }
  private restore() {
    for (const key of stored()) {
      const draft = unpackDraft(localStorage.getItem(key)), id = key.slice(prefix.length);
      if (!draft || texts.items.some((t) => t.id === id)) continue;
      texts.restore(new TextFile(draft.name, draft.text, draft.eol, id, draft.changed));
      this.mine.add(key);
    }
  }
  /** Writes what has changed now. Gives whether everything is kept. */
  flush() {
    clearTimeout(this.timer);
    if (!this.on || this.paused) return false;
    this.problem = '';
    const open = new Set<string>();
    for (const f of texts.items) {
      if (!f.text) continue;
      const key = prefix + f.id, value = packDraft(f);
      open.add(key);
      try {
        if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
        this.mine.add(key);
      } catch {
        // An older copy would be mistaken for this one.
        localStorage.removeItem(key);
        this.problem = `${f.name} is too large to keep on this device. Save it to keep it.`;
      }
    }
    for (const key of this.mine) if (!open.has(key)) { localStorage.removeItem(key); this.mine.delete(key); }
    return !this.problem;
  }
  turn(on: boolean) {
    try {
      if (on) localStorage.setItem(setting, '1');
      else { clearTimeout(this.timer); for (const key of [setting, ...stored()]) localStorage.removeItem(key); this.mine.clear(); }
    } catch { this.problem = 'This browser does not let the page keep anything.'; return; }
    this.problem = '';
    this.on = on;
    if (on) this.flush();
  }
  /** Before the page empties itself on the way out, so that the draft stays. */
  pause() { this.flush(); this.paused = true; }
  resume() { this.paused = false; if (this.on) this.restore(); }
}
export const draft = new DraftKeeper();
