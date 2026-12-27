import { untrack } from 'svelte';
import { painter } from '../engine/video-paint';
import type { Doc } from '../lib/doc';
import { layout } from '../lib/layout';
import { outputTime, placeAt, playlist, resultSeconds, stepSeconds } from '../lib/playlist';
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
  /** Where the preview is in the result, in seconds. */
  out = $state(0);
  private step = 0;
  private last = 0;
  private el: HTMLVideoElement | null = null;
  private item: Item | null = null;
  /** The compressed result, shown next to the original and kept in step with it. */
  private after: HTMLVideoElement | null = null;
  private afterFrom = 0;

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
      if (this.playing) this.advance(item, el);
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
  /** `from` is where it begins in the result, for one that holds only a part. */
  showAfter(el: HTMLVideoElement, from = 0) {
    this.after = el;
    this.afterFrom = from;
    el.onloadeddata = () => this.follow(true);
    return () => { if (this.after === el) this.after = null; };
  }
  /**
   * Moves a playing preview on. The browser plays a video forwards on its own. Backwards, and while a frame stands
   * still, the video is paused and moved by hand.
   */
  private advance(item: Item, el: HTMLVideoElement) {
    const { clip, music } = editor.view(item), { duration } = item.video!.info, steps = playlist(clip, duration), s = steps[this.step];
    const now = performance.now(), passed = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (!s) { this.pause(); this.seek(steps[0].start); return; }
    const before = steps.slice(0, this.step).reduce((n, x) => n + stepSeconds(x, clip.speed), 0), length = stepSeconds(s, clip.speed);
    let done = false;
    if (s.hold === null && !s.backwards) {
      if (el.seeking || el.readyState < 2) return;
      if (el.currentTime < s.start - 0.05 || el.currentTime > s.end + 0.3) { el.currentTime = s.start; return; }
      done = el.currentTime >= s.end - 0.01 || el.ended;
      if (el.paused && !done) void el.play().catch(() => this.pause());
      item.time = Math.min(el.currentTime, s.end);
      this.out = before + Math.max(0, item.time - s.start) / (clip.speed / 100);
    } else {
      if (!el.paused) el.pause();
      this.out = Math.max(before, this.out + passed);
      done = this.out >= before + length;
      item.time = Math.min(duration - 0.001, placeAt([s], clip.speed, this.out - before).time);
      if (!el.seeking && Math.abs(el.currentTime - item.time) > 0.5 / item.video!.info.fps) el.currentTime = item.time;
    }
    if (done) {
      if (++this.step >= steps.length) { this.pause(); this.seek(steps[0].backwards ? steps[0].end : steps[0].start); return; }
      this.out = before + length;
      const next = steps[this.step];
      if (next.hold === null && !next.backwards && Math.abs(el.currentTime - next.start) > 0.05) el.currentTime = next.start;
    }
    this.follow();
    this.music.follow(music, this.out, resultSeconds(clip, duration));
  }
  /** Moves the result to the same moment. */
  private follow(exact = false) {
    const { after } = this;
    if (!after) return;
    const last = Number.isFinite(after.duration) ? after.duration - 0.02 : Infinity, at = Math.min(last, Math.max(0, this.out - this.afterFrom));
    if (Math.abs(after.currentTime - at) > (exact || !this.playing ? 0.005 : 0.15)) after.currentTime = at;
    if (this.playing && after.paused) void after.play().catch(() => {});
  }
  seek(time: number) {
    const { item, el } = this;
    if (!item || !el) return;
    const { duration } = item.video!.info;
    item.time = Math.min(Math.max(0, time), Math.max(0, duration - 0.001));
    el.currentTime = item.time;
    this.find(item);
    this.follow(true);
  }
  /** Works out which step the moment on screen belongs to. */
  private find(item: Item) {
    const { clip } = editor.view(item), { duration } = item.video!.info, steps = playlist(clip, duration);
    this.out = outputTime(clip, duration, item.time);
    this.step = placeAt(steps, clip.speed, this.out).step;
    return steps;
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
    const steps = this.find(item), inside = steps.some((s) => s.hold === null && item.time >= s.start - 0.02 && item.time < s.end - 0.05);
    // At the end of the result, which is the start of a video played backwards, it begins again.
    if (!inside || this.out > resultSeconds(editor.view(item).clip, item.video!.info.duration) - 0.05) { this.seek(steps[0].backwards ? steps[0].end : steps[0].start); this.step = 0; this.out = 0; }
    this.last = performance.now();
    const { clip } = editor.view(item);
    if (clip.volume > 0 && !this.boost) {
      const context = this.context ??= new AudioContext();
      this.boost = context.createGain();
      el.volume = 1;
      context.createMediaElementSource(el).connect(this.boost).connect(context.destination);
    }
    void this.context?.resume();
    this.tune(clip.speed, clip.volume);
    const s = playlist(clip, item.video!.info.duration)[this.step];
    if (s && (s.backwards || s.hold !== null)) { this.playing = true; return; }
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
