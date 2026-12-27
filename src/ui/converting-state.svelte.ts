import { tabs } from './tabs.svelte';

/** The engine for older files is only loaded with the first one. */
const engine = () => import('../engine/old').catch(() => { throw new Error('This part of the editor could not be loaded. Connect to the internet once, then reload.'); });

interface Job { file: File; show: boolean; open: (made: File, show: boolean) => Promise<void> }

/** Older videos waiting to be converted, one at a time, because each takes a whole processor. */
class Converting {
  private waiting = $state.raw<Job[]>([]);
  /** The name of the file being converted. */
  name = $state('');
  progress = $state(0);
  private running: AbortController | null = null;
  get left() { return this.waiting.length; }

  add(file: File, show: boolean, open: Job['open']) {
    this.waiting = [...this.waiting, { file, show, open }];
    if (!this.running) void this.run();
  }
  private async run() {
    while (this.waiting.length) {
      const [{ file, show, open }, ...rest] = this.waiting, stop = (this.running = new AbortController());
      this.waiting = rest;
      this.name = file.name;
      this.progress = 0;
      try {
        const { convertOld, Stopped } = await engine();
        try {
          const { file: made, lost } = await convertOld(file, (p) => { this.progress = p; }, stop.signal);
          if (stop.signal.aborted) continue;
          await open(made, show);
          if (lost) this.say(`The sound of ${file.name} (${lost}) could not be read, so it was left out.`);
        } catch (e) { if (!(e instanceof Stopped)) this.say(`${file.name} could not be opened. ${(e as Error).message}`); }
      } catch (e) { this.say((e as Error).message); }
    }
    this.running = null;
    this.name = '';
  }
  private say(text: string) { tabs.message = [tabs.message, text].filter(Boolean).join(' '); }
  /** Gives up the one being converted. Those waiting still follow. */
  stop() { this.running?.abort(); }
  stopAll() { this.waiting = []; this.stop(); }
}
export const converting = new Converting();
