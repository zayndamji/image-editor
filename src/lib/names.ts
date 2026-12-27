// Names for saved files, from a pattern such as "{date} {name}".

export interface NameValues { name: string; number: number; /** How many files there are, so numbers line up. */ of: number; date: string; width: number; height: number }

/** Characters no common file system takes, and length. */
const clean = (name: string) => name.replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '-').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 180);

export function fillName(pattern: string, v: NameValues): string {
  const words: Record<string, string> = { name: v.name, number: String(v.number).padStart(String(v.of).length, '0'), date: v.date, size: `${v.width}x${v.height}` };
  return clean(pattern.replace(/\{(\w+)\}/g, (all, key: string) => (Object.hasOwn(words, key) ? words[key] : all))) || clean(v.name) || 'file';
}

/** A chosen name with the ending of its type, and never the same as the file it came from. */
export function fileName(chosen: string, original: string, ending: string): string {
  const base = clean(chosen), full = base.toLowerCase().endsWith(`.${ending}`) ? base : `${base}.${ending}`;
  return full.toLowerCase() === original.toLowerCase() ? `${full.slice(0, -ending.length - 1)}-edited.${ending}` : full;
}
