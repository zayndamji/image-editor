import { AudioSample, AudioSampleSource, Output, Quality, VideoSample, VideoSampleSource } from 'mediabunny';
import { layerEnd, layerGain, mixInto, type Layer } from '../lib/mix';
import { slidePlace, slidesAt, slideshowSeconds, type SlideOptions } from '../lib/slides';
import type { Channels } from '../lib/sound';
import { drawBackdrop } from './render';
import { SoundReader } from './sound-reader';

const fps = 30, soundRate = 48_000;
interface Making { codec: 'avc' | 'vp9'; sound: 'aac' | 'opus'; quality: Quality }

/** Draws pictures one after another into a video, with a sound under them that ends with the last one. */
export async function writeSlides(output: Output, pictures: Blob[], o: SlideOptions, music: { file: Blob; seconds: number; layer: Layer } | null, how: Making, progress: (share: number) => void) {
  const picture = new VideoSampleSource({ codec: how.codec, quality: how.quality, keyFrameInterval: 5 });
  output.addVideoTrack(picture, { frameRate: fps });
  const sound = music ? new AudioSampleSource({ codec: how.sound, quality: new Quality({ bitrate: 160_000 }) }) : null;
  if (sound) output.addAudioTrack(sound);
  await output.start();
  const total = slideshowSeconds(pictures.length, o), frames = Math.max(1, Math.round(total * fps));

  const draw = async () => {
    const canvas = new OffscreenCanvas(o.w, o.h), ctx = canvas.getContext('2d', { alpha: false })!, open = new Map<number, OffscreenCanvas>();
    ctx.imageSmoothingQuality = 'high';
    /** A picture on its background, a little larger than needed so that zooming in keeps it sharp. */
    const get = async (index: number) => {
      const have = open.get(index);
      if (have) return have;
      const bitmap = await createImageBitmap(pictures[index]), place = slidePlace({ w: bitmap.width, h: bitmap.height }, { ...o, zoom: false }, 0), k = o.zoom ? 1.08 : 1;
      const made = new OffscreenCanvas(Math.max(1, Math.round(place.w * k)), Math.max(1, Math.round(place.h * k))), to = made.getContext('2d')!;
      to.imageSmoothingQuality = 'high';
      to.drawImage(bitmap, 0, 0, made.width, made.height);
      bitmap.close();
      open.set(index, made);
      return made;
    };
    for (let f = 0; f < frames; f++) {
      const time = f / fps, shown = slidesAt(pictures.length, o, time);
      for (const index of open.keys()) if (index < shown[0].index) open.delete(index); // only what is on screen stays in memory
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, o.w, o.h);
      for (const s of shown) {
        const made = await get(s.index), p = slidePlace({ w: made.width, h: made.height }, o, s.share);
        ctx.globalAlpha = s.alpha;
        if (o.back === 'white') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, o.w, o.h); }
        else if (o.back === 'blur') drawBackdrop(ctx, made, 0, 0, o.w, o.h);
        else if (o.back === 'black') ctx.fillRect(0, 0, o.w, o.h);
        ctx.drawImage(made, p.x, p.y, p.w, p.h);
      }
      ctx.globalAlpha = 1;
      const frame = new VideoSample(canvas, { timestamp: time, duration: 1 / fps });
      await picture.add(frame);
      frame.close();
      progress(f / frames);
    }
    picture.close();
  };
  const hear = async () => {
    if (!sound || !music) return;
    const reader = new SoundReader(music.file, soundRate, music.layer.loop), all = Math.round(total * soundRate), first = Math.round(music.layer.at * soundRate), last = Math.round(layerEnd(music.layer, music.seconds, total) * soundRate);
    for (let at = 0; at < all; at += soundRate / 2) {
      const n = Math.min(soundRate / 2, all - at), out: Channels = [new Float32Array(n), new Float32Array(n)], a = Math.max(at, first), b = Math.min(at + n, last);
      if (b > a) mixInto(out.map((c) => c.subarray(a - at, b - at)), await reader.next(b - a), soundRate, a / soundRate, (t) => layerGain(music.layer, music.seconds, total, t));
      const data = new Float32Array(n * 2);
      data.set(out[0]); data.set(out[1], n);
      const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: soundRate, timestamp: at / soundRate });
      await sound.add(sample);
      sample.close();
    }
    sound.close();
  };
  await Promise.all([draw(), hear()]);
  await output.finalize();
}
