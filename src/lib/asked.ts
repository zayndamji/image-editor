import { converts, goodQuality, shrinks, type Doc, type Settings } from './doc';
import { sameFormat, type Format, type Output, type VideoFormat } from './files';
import { keepsKind } from './keeps-kind';
import type { VideoInfo } from './video';

/** What is known of a file, to work out what is made of it. */
export interface Source { format: Format; video?: { info: VideoInfo } | null }

/** High enough that converting alone, or saving an edit, is not seen to lose anything. */
const high = { photo: 92, video: 85 };

/** Whether a video's picture and sound can go into another kind of file as they are. */
export function canCopy({ codec, sound }: VideoInfo, to: VideoFormat): boolean {
  if (to === 'mkv') return true;
  if (to === 'webm') return ['vp8', 'vp9', 'av1'].includes(codec) && (!sound || ['opus', 'vorbis'].includes(sound));
  return ['avc', 'hevc'].includes(codec) && (!sound || sound === 'aac');
}

/** The kind of file these options make of a source. */
export function kindOf(s: Settings, source: Source): Output | VideoFormat {
  if (source.video) { const f = converts(s, true) ? s.video.format : source.video.info.kind; return f === 'av1' || f === 'smallest' ? 'webm' : f; }
  return converts(s) && s.format !== 'same' ? s.format : sameFormat(source.format);
}

/**
 * The full options for the encoder. Convert alone changes the kind of file in high quality, or copies a video's picture
 * where that is possible. Compress alone keeps the kind.
 */
export function resolve(s: Settings, source: Source, doc: Doc): Settings {
  const smaller = shrinks(s), to = kindOf(s, source);
  if (source.video) {
    const { info } = source.video, format = converts(s, true) ? s.video.format : info.kind;
    if (smaller) return { ...s, video: { ...s.video, format, mode: s.video.mode === 'size' ? 'size' : 'quality' } };
    const copy = format === to && to !== 'gif' && to !== 'webp' && canCopy(info, to as VideoFormat) && !doc.music.length && keepsKind(doc, info.duration);
    return { ...s, smaller: false, neverLarger: false, video: { ...s.video, format, mode: copy ? 'copy' : 'quality', quality: high.video, rate: null, soundRate: null } };
  }
  const format = to as Output;
  if (smaller) return { ...s, format };
  return { ...s, format, mode: 'quality', quality: high.photo, colors: 256, neverLarger: false, lossless: format === 'png' || ((format === 'webp' || format === 'jxl') && s.lossless) };
}

/** Another file's options with those of one tool taken over, as when a tool is used on all open files. */
export function share(from: Settings, to: Settings, tool: 'compress' | 'convert', source: Source): Settings {
  const v = from.video;
  const next: Settings = tool === 'convert'
    ? { ...to, convert: from.convert, format: from.format, lossless: from.lossless, icoSizes: from.icoSizes, still: from.still, video: { ...to.video, format: v.format, fps: v.fps, width: v.width, colors: v.colors, dither: v.dither, loops: v.loops } }
    : { ...to, smaller: from.smaller, mode: from.mode, quality: from.quality, lossless: from.lossless, colors: from.colors, targetKB: from.targetKB, shrink: from.shrink, neverLarger: from.neverLarger, video: { ...to.video, mode: v.mode, quality: v.quality, targetMB: v.targetMB, shrink: v.shrink, rate: v.rate, soundRate: v.soundRate } };
  return next;
}
/** A quality means something else in each format, so it is only carried over to the same one. */
export const fitQuality = (s: Settings, source: Source, was: Output | VideoFormat): Settings => {
  const to = kindOf(s, source);
  return source.video || to === was ? s : { ...s, quality: goodQuality(to as Output) };
};
