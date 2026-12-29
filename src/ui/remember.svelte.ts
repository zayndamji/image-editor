export type Theme = 'system' | 'light' | 'dark';
const off = 'forget', look = 'theme';

/** What stays on this device between visits: only settings, and only while the person allows it. */
class Remember {
  on = $state(true);
  theme = $state<Theme>('system');
  constructor() {
    try {
      this.on = localStorage.getItem(off) !== '1';
      const theme = localStorage.getItem(look);
      if (theme === 'light' || theme === 'dark') this.theme = theme;
    } catch { /* storage is blocked, so nothing is kept */ }
    this.show();
  }
  read<T>(key: string): Partial<T> { try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>; } catch { return {}; } }
  write(key: string, value: unknown) { if (this.on) try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not kept, still works */ } }
  setTheme(theme: Theme) {
    this.theme = theme;
    this.show();
    try { if (theme === 'system') localStorage.removeItem(look); else if (this.on) localStorage.setItem(look, theme); } catch { /* the same */ }
  }
  /** Turned off, everything kept so far goes too, apart from the wish not to keep anything. */
  allow(on: boolean) {
    this.on = on;
    try { if (on) localStorage.removeItem(off); else { for (const key of ['compress', 'sound', 'recipes', 'names', 'commands', look]) localStorage.removeItem(key); localStorage.setItem(off, '1'); } } catch { /* the same */ }
  }
  private show() { if (this.theme === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = this.theme; }
}
export const remember = new Remember();
