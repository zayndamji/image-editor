import { untrack } from 'svelte';
import { clipRange } from '../lib/video';
import { editor, type Item } from './store.svelte';

/** Plays the open video. The picture and the time strip are separate parts of the screen, so they share this. */
class Player {
  playing = $state(false);
  private el: HTMLVideoElement | null = null;
  private item: Item | null = null;
  /** The compressed result, shown next to the original and kept in step with it. */
  private after: HTMLVideoElement | null = null;

  range(item: Item) { return clipRange(editor.view(item).clip, item.video!.info.duration); }

  /** Connects the picture on screen. Used with {@attach}. */
  show(item: Item, el: HTMLVideoElement) {
    this.el = el;
    this.item = item;
    el.currentTime = untrack(() => item.time); // reading it here must not connect the picture again whenever it changes
    let live = true;
    const tick = () => {
      if (!live) return;
      if (this.playing && el.readyState > 1 && !el.seeking) {
        const { start, end } = this.range(item);
        if (el.currentTime >= end - 0.01 || el.ended) { this.pause(); this.seek(start); } else item.time = el.currentTime;
        this.follow();
      }
      requestAnimationFrame(tick);
    };
    untrack(tick);
    return () => {
      live = false;
      this.pause();
      if (this.el === el) this.el = this.item = null;
    };
  }
  showAfter(el: HTMLVideoElement) {
    this.after = el;
    el.onloadeddata = () => this.follow(true);
    return () => { if (this.after === el) this.after = null; };
  }
  /** Moves the result to the same moment. The result starts where the trim starts. */
  private follow(exact = false) {
    const { after, item, el } = this;
    if (!after || !item || !el) return;
    const at = Math.max(0, item.time - this.range(item).start);
    if (Math.abs(after.currentTime - at) > (exact || !this.playing ? 0.005 : 0.15)) after.currentTime = at;
    if (this.playing && after.paused) void after.play().catch(() => {});
  }
  seek(time: number) {
    const { item, el } = this;
    if (!item || !el) return;
    item.time = Math.min(Math.max(0, time), Math.max(0, item.video!.info.duration - 0.001));
    el.currentTime = item.time;
    this.follow(true);
  }
  toggle() { if (this.playing) this.pause(); else void this.play(); }
  private async play() {
    const { item, el } = this;
    if (!item || !el) return;
    const { start, end } = this.range(item);
    if (item.time < start || item.time >= end - 0.05) this.seek(start);
    try { await el.play(); this.playing = true; } catch { this.playing = false; }
  }
  pause() {
    this.playing = false;
    this.el?.pause();
    this.after?.pause();
  }
}
export const player = new Player();
