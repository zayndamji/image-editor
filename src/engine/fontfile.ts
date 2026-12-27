import type { FontFile } from '../lib/doc';

// The person's own fonts, in the page or in a worker. Nothing is stored: they are gone with the page or the worker.

const added = new Map<string, FontFace>();
const set = () => (typeof document !== 'undefined' ? document.fonts : (self as unknown as { fonts: FontFaceSet }).fonts);

/** Makes a font usable for drawing. A font made from bytes is ready at once. */
export function useFont({ family, data }: FontFile) {
  if (added.has(family)) return;
  const face = new FontFace(family, data);
  set().add(face);
  added.set(family, face);
  face.load().catch(() => {});
}
/** Whether these bytes are a font the browser can read. */
export async function isFont(data: ArrayBuffer): Promise<boolean> {
  try { await new FontFace('test', data.slice(0)).load(); return true; } catch { return false; }
}
export function releaseFonts() {
  for (const face of added.values()) set().delete(face);
  added.clear();
}
