// A recipe is the edits that make sense on any image, and how to save it, under a name.
import { converts, defaultDoc, defaultSettings, shrinks, type Doc, type Settings, type TextItem } from './doc';
import { noChoice } from './exif';
import { formatName, type Output } from './files';
import { orientedSize, type Rect } from './geometry';

const parts = ['resize', 'upscale', 'adjust', 'curves', 'effects', 'transparency', 'recolor', 'frame', 'smear', 'denoise', 'distort'] as const;
export interface Recipe {
  name: string;
  /** `crop` is in fractions of the turned image, so it fits any size. */
  edits: Pick<Doc, (typeof parts)[number] | 'shape' | 'text' | 'meta'> & { crop: Rect | null };
  settings: Omit<Settings, 'video'>;
}

export function makeRecipe(name: string, doc: Doc, settings: Settings, w: number, h: number): Recipe {
  const c = doc.shape.crop, size = orientedSize(w, h, doc.shape.turns), { video: _, ...output } = settings;
  const edits = Object.fromEntries(parts.map((p) => [p, doc[p]])) as Pick<Doc, (typeof parts)[number]>;
  const { newDate: __, ...meta } = doc.meta, { backdrop: ___, ...transparency } = doc.transparency;
  return {
    name, settings: output,
    edits: {
      ...edits, shape: { ...doc.shape, crop: null }, crop: c && { x: c.x / size.w, y: c.y / size.h, w: c.w / size.w, h: c.h / size.h },
      // Pictures and fonts are files of their own, which are not kept. A location is only kept when asked for one file.
      transparency, text: doc.text.map((t) => ({ ...t, face: null })), meta: { ...meta, location: false },
    },
  };
}

/** The image's edits with the recipe's in their place. Drawings, covered areas and the like stay. */
export function applyRecipe(doc: Doc, { edits }: Recipe, w: number, h: number): Doc {
  const { crop, ...rest } = edits, size = orientedSize(w, h, rest.shape.turns);
  const inside = crop && { x: Math.round(crop.x * size.w), y: Math.round(crop.y * size.h), w: Math.max(1, Math.round(crop.w * size.w)), h: Math.max(1, Math.round(crop.h * size.h)) };
  return { ...doc, ...rest, shape: { ...rest.shape, crop: inside } };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const plain = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : Array.isArray(v) ? v.every(plain) : isObject(v) ? Object.values(v).every(plain) : true);
/** Stored values are only taken where they are of the same kind as the usual ones. */
function like<T>(value: unknown, usual: T): T {
  if (Array.isArray(usual)) return (Array.isArray(value) && plain(value) ? value : usual) as T;
  if (isObject(usual)) return (isObject(value) && plain(value)
    ? { ...value, ...Object.fromEntries(Object.entries(usual).map(([k, v]) => [k, like(value[k], v)])) } : usual) as T;
  if (usual === null) return (value === undefined || !plain(value) ? usual : value) as T;
  return (typeof value === typeof usual && plain(value) ? value : usual) as T;
}

export function readRecipes(stored: unknown): Recipe[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((r): Recipe[] => {
    if (!isObject(r) || typeof r.name !== 'string' || !isObject(r.edits) || !isObject(r.settings)) return [];
    const e = r.edits, { video: _, ...usual } = defaultSettings, settings = like(r.settings, usual);
    if (settings.format !== 'same' && !Object.hasOwn(formatName, settings.format)) settings.format = usual.format;
    const crop = isObject(e.crop) && [e.crop.x, e.crop.y, e.crop.w, e.crop.h].every((n) => typeof n === 'number' && Number.isFinite(n)) ? (e.crop as unknown as Rect) : null;
    const text = like(e.text, [] as TextItem[]).filter((t) => isObject(t) && typeof t.text === 'string' && Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.size));
    const edits = Object.fromEntries(parts.map((p) => [p, like(e[p], defaultDoc[p])])) as Pick<Doc, (typeof parts)[number]>;
    return [{ name: r.name, settings, edits: { ...edits, shape: like(e.shape, defaultDoc.shape), crop, text, meta: { ...like(e.meta, noChoice), location: false } } }];
  });
}

/** What a recipe holds, in plain words. */
export function recipeWords({ edits: e, settings: s }: Recipe): string {
  const changed = (p: (typeof parts)[number] | 'meta') => JSON.stringify(e[p]) !== JSON.stringify(p === 'meta' ? noChoice : defaultDoc[p]);
  const list = [
    e.crop && 'crop', e.shape.turns && 'turn', (e.shape.flipH || e.shape.flipV) && 'flip', e.shape.angle && 'straighten', e.shape.circle && 'circle',
    changed('resize') && 'resize', changed('upscale') && 'upscale', (changed('adjust') || changed('curves')) && 'color', changed('effects') && 'looks and blur',
    changed('recolor') && 'replaced color', changed('transparency') && 'transparency', changed('frame') && 'border', e.text.length && 'text', changed('meta') && 'metadata',
  ].filter(Boolean).join(', ');
  const format = s.format === 'same' || !converts(s as Settings) ? 'Same format' : formatName[s.format as Output];
  const how = !shrinks(s as Settings) ? '' : s.mode === 'size' ? `, under ${s.targetKB} KB` : s.lossless && ['png', 'webp', 'jxl'].includes(s.format) ? ', every pixel exact' : ['jpeg', 'webp', 'avif', 'jxl'].includes(s.format) ? `, quality ${s.quality}` : '';
  return `${list ? `${list[0].toUpperCase()}${list.slice(1)}. ` : ''}${format}${how}.`;
}
