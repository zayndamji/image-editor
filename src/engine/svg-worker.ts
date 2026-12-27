import { editSvg, type SvgEdits } from '../lib/svg';

self.onmessage = ({ data: { id, text, edits } }: MessageEvent<{ id: number; text: string; edits: SvgEdits }>) => {
  try { self.postMessage({ id, made: editSvg(text, edits) }); } catch (e) { self.postMessage({ id, error: e instanceof Error && e.message.startsWith('This SVG') ? e.message : 'This SVG could not be read.' }); }
};
