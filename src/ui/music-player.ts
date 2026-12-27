import { layerEnd, layerGain } from '../lib/mix';
import type { Music } from '../lib/doc';

/** Plays added sounds in step with a video that is being previewed. */
export class MusicPlayer {
  private context: AudioContext | null = null;
  private playing = new Map<number, { file: Blob; el: HTMLAudioElement; gain: GainNode }>();

  /** Call this again and again while the video plays. `time` and `total` are in seconds of the result. */
  follow(list: Music[], time: number, total: number) {
    for (const [id, p] of this.playing) if (!list.some((m) => m.id === id && m.sound.file === p.file)) this.drop(id);
    for (const m of list) {
      const { seconds, file } = m.sound, on = time >= m.at && time < layerEnd(m, seconds, total) - 0.02;
      let p = this.playing.get(m.id);
      if (!on) { p?.el.pause(); continue; }
      if (!p) {
        const context = this.context ??= new AudioContext(), el = new Audio(URL.createObjectURL(file)), gain = context.createGain();
        void context.resume();
        context.createMediaElementSource(el).connect(gain).connect(context.destination);
        this.playing.set(m.id, p = { file, el, gain });
      }
      p.el.loop = m.loop;
      p.gain.gain.value = layerGain(m, seconds, total, time);
      const at = (time - m.at) % seconds;
      if (Math.abs(p.el.currentTime - at) > 0.15 && Math.abs(p.el.currentTime - at) < seconds - 0.15) p.el.currentTime = at;
      if (p.el.paused) void p.el.play().catch(() => {});
    }
  }
  pause() { for (const p of this.playing.values()) p.el.pause(); }
  private drop(id: number) {
    const { el, gain } = this.playing.get(id)!, url = el.src;
    el.pause();
    el.removeAttribute('src');
    el.load();
    gain.disconnect();
    URL.revokeObjectURL(url);
    this.playing.delete(id);
  }
  /** Lets go of the files and the sound output. */
  release() {
    for (const id of [...this.playing.keys()]) this.drop(id);
    void this.context?.close();
    this.context = null;
  }
}
