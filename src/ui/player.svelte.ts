import { untrack } from 'svelte';
import { painter } from '../engine/video-paint';
import type { Doc } from '../lib/doc';
import { layout } from '../lib/layout';
import { keptParts, keptSeconds, outputTime } from '../lib/parts';
import { clipRange } from '../lib/video';
import { MusicPlayer } from './music-player';
import { editor, type Item } from './store.svelte';

/** Tells a video on screen to let go of its file and decoder. Browsers can hold both long after it is removed. */
export const unloads = (el: Element) => () => {
  const video = el as HTMLVideoElement;
  video.pause();
  video.removeAttribute('src');
  video.load();
};

/** Plays the open video. The picture and the time strip are separate parts of the screen, so they share this. */
class Player {
  playing = $state(false);
  private el: HTMLVideoElement | null = null;
  private item: Item | null = null;
  /** The compressed result, shown next to the original and kept in step with it. */
  private after: HTMLVideoElement | null = null;

  private music = new MusicPlayer();
  private context: AudioContext | null = null;
  /** Makes the picture on screen louder than a video can be on its own. Made only when that is asked for. */
  private boost: GainNode | null = null;

  /** Plays at the speed and volume of the edits. */
  tune(speed: number, volume: number) {
    const { el } = this;
    if (!el) return;
    el.playbackRate = speed / 100;
    const k = 10 ** (volume / 20);
    if (this.boost) this.boost.gain.value = k; else el.volume = Math.min(1, k);
  }
  range(item: Item) { return clipRange(editor.view(item).clip, item.video!.info.duration); }

  /** Connects the picture on screen. Used with {@attach}. */
  show(item: Item, el: HTMLVideoElement) {
    this.el = el;
    this.item = item;
    this.boost = null;
    el.currentTime = untrack(() => item.time); // reading it here must not connect the picture again whenever it changes
    let live = true;
    const tick = () => {
      if (!live) return;
      if (this.playing && el.readyState > 1 && !el.seeking) {
        // Only what is kept is played: past the end of one part comes the next, and after the last one it stops.
        const now = el.currentTime, parts = keptParts(editor.view(item).clip, item.video!.info.duration), next = parts.find((p) => now < p.end - 0.01);
        if (!next || el.ended) { this.pause(); this.seek(parts[0].start); } else if (now < next.start - 0.02) this.seek(next.start); else item.time = now;
        this.follow();
        const { clip, music } = editor.view(item), { duration } = item.video!.info;
        if (this.playing) this.music.follow(music, outputTime(clip, duration, el.currentTime), keptSeconds(clip, duration));
      }
      requestAnimationFrame(tick);
    };
    untrack(tick);
    return () => {
      live = false;
      this.pause();
      if (this.el === el) this.el = this.item = null;
      this.music.release();
      this.boost?.disconnect();
      this.boost = null;
      void this.context?.close();
      this.context = null;
    };
  }
  showAfter(el: HTMLVideoElement) {
    this.after = el;
    el.onloadeddata = () => this.follow(true);
    return () => { if (this.after === el) this.after = null; };
  }
  /** Moves the result to the same moment. */
  private follow(exact = false) {
    const { after, item, el } = this;
    if (!after || !item || !el) return;
    const at = outputTime(editor.view(item).clip, item.video!.info.duration, item.time);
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
  /** The frame on screen with these edits, or null while there is none. */
  picture(doc: Doc) {
    const { item, el } = this;
    if (!item || !el || el.readyState < 2) return null;
    const { w, h } = item;
    return painter(doc, w, h, layout(doc, w, h).out, item.video!.info)((ctx) => ctx.drawImage(el, 0, 0, w, h), el.currentTime);
  }
  toggle() { if (this.playing) this.pause(); else void this.play(); }
  private async play() {
    const { item, el } = this;
    if (!item || !el) return;
    const { start, end } = this.range(item);
    if (item.time < start || item.time >= end - 0.05) this.seek(start);
    const { clip } = editor.view(item);
    if (clip.volume > 0 && !this.boost) {
      const context = this.context ??= new AudioContext();
      this.boost = context.createGain();
      el.volume = 1;
      context.createMediaElementSource(el).connect(this.boost).connect(context.destination);
    }
    void this.context?.resume();
    this.tune(clip.speed, clip.volume);
    try { await el.play(); this.playing = true; } catch { this.playing = false; }
  }
  pause() {
    this.playing = false;
    this.el?.pause();
    this.after?.pause();
    this.music.pause();
  }
}
export const player = new Player();
