/**
 * The files of a ZIP that is being changed, as a plain list that is replaced and never changed in place.
 * A file goes by its path. A folder goes by its path with a slash at the end, whether or not the ZIP lists it.
 */
export interface ZipItem {
  path: string; folder: boolean; size: number;
  /** Its size in the ZIP, or a guess for one that is not packed yet. */
  packed: number;
  date: Date | null;
  /** The checksum, or 0 when it is not known. */
  crc: number;
  locked: boolean;
  /** The ZIP gave it an odd path, which was cleaned up. */
  odd: boolean;
  /** Where its bytes are. Only the app looks inside. */
  from: unknown;
}
/** One line on screen. */
export interface Row { key: string; name: string; folder: boolean; size: number; packed: number; files: number; date: Date | null; item: ZipItem | null }

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const nameOf = (key: string) => key.replace(/\/$/, '').split('/').pop()!;
/** The folder something is in, as "a/b/", or "" at the top. */
export const folderOf = (key: string) => key.replace(/\/$/, '').replace(/[^/]*$/, '');
const keyOf = (i: ZipItem) => (i.folder ? `${i.path}/` : i.path);
const same = (path: string) => path.toLowerCase();

export function rowsIn(items: ZipItem[], folder: string): Row[] {
  const inside = new Map<string, Row>(), files: Row[] = [];
  for (const i of items) {
    const key = keyOf(i);
    if (!key.startsWith(folder) || key === folder) continue;
    const slash = key.indexOf('/', folder.length);
    if (slash < 0) { files.push({ key, name: nameOf(key), folder: false, size: i.size, packed: i.packed, files: 1, date: i.date, item: i }); continue; }
    const at = key.slice(0, slash + 1), row = inside.get(at) ?? { key: at, name: nameOf(at), folder: true, size: 0, packed: 0, files: 0, date: null, item: null };
    if (!i.folder) { row.size += i.size; row.packed += i.packed; row.files++; }
    inside.set(at, row);
  }
  const sort = (rows: Row[]) => rows.sort((a, b) => order.compare(a.name, b.name));
  return [...sort([...inside.values()]), ...sort(files)];
}
export const search = (items: ZipItem[], words: string): Row[] => items.filter((i) => !i.folder && same(i.path).includes(same(words.trim())))
  .map((i) => ({ key: i.path, name: i.path, folder: false, size: i.size, packed: i.packed, files: 1, date: i.date, item: i }));

/** Every folder, also those that are only part of a path. */
export function folders(items: ZipItem[]): string[] {
  const all = new Set<string>();
  for (const i of items) for (let at = folderOf(i.folder ? `${i.path}/x` : i.path); at && !all.has(at); at = folderOf(at)) all.add(at);
  return [...all].sort(order.compare);
}
const within = (key: string, chosen: ReadonlySet<string>) => {
  if (chosen.has(key)) return true;
  for (let at = folderOf(key); at; at = folderOf(at)) if (chosen.has(at)) return true;
  return false;
};
/** The items that are chosen themselves or lie in a chosen folder. */
export const expand = (items: ZipItem[], chosen: ReadonlySet<string>) => items.filter((i) => within(keyOf(i), chosen));

/** Gives a path that is taken a number, as in "photo 2.jpg". */
function free(path: string, taken: ReadonlySet<string>): string {
  const folder = folderOf(path), name = path.slice(folder.length), dot = name.lastIndexOf('.'), cut = dot > 0 ? dot : name.length;
  let next = path;
  for (let n = 2; taken.has(same(next)); n++) next = `${folder}${name.slice(0, cut)} ${n}${name.slice(cut)}`;
  return next;
}
/** Makes every path its own. Archives can hold the same one twice. */
export function unique(items: ZipItem[]): ZipItem[] {
  const parents = new Set(folders(items).map((f) => same(f.slice(0, -1)))), files = new Set<string>(), listed = new Set<string>();
  return items.flatMap((i) => {
    if (i.folder) { if (listed.has(i.path)) return []; listed.add(i.path); return [i]; }
    const path = parents.has(same(i.path)) || files.has(i.path) ? free(i.path, new Set([...parents, ...[...files].map(same)])) : i.path;
    files.add(path);
    return [path === i.path ? i : { ...i, path }];
  });
}

/** Why something can't have this name, or an empty string. */
export function checkName(items: ZipItem[], key: string, name: string): string {
  if (!name.trim() || name === '.' || name === '..') return 'Type a name.';
  if (/[/\\]/.test(name)) return 'A name can’t have a slash in it.';
  const next = same(folderOf(key) + name);
  return next !== same(key.replace(/\/$/, '')) && rowsIn(items, folderOf(key)).some((r) => same(r.key.replace(/\/$/, '')) === next) ? 'That name is already used here.' : '';
}
export function rename(items: ZipItem[], key: string, name: string): ZipItem[] {
  const next = folderOf(key) + name.trim();
  return items.map((i) => (keyOf(i) === key ? { ...i, path: next } : key.endsWith('/') && i.path.startsWith(key) ? { ...i, path: `${next}/${i.path.slice(key.length)}` } : i));
}
export const emptyFolder = (items: ZipItem[], into: string, name: string): ZipItem[] =>
  [...items, { path: into + name.trim(), folder: true, size: 0, packed: 0, date: new Date(), crc: 0, locked: false, odd: false, from: null }];

/** Folders that would vanish with their last file stay, as empty ones. */
function keep(before: ZipItem[], after: ZipItem[], gone: ReadonlySet<string>): ZipItem[] {
  const left = new Set(folders(after));
  let list = after;
  for (const f of new Set([...gone].map(folderOf))) if (f && !left.has(f) && !within(f, gone) && folders(before).includes(f)) list = emptyFolder(list, folderOf(f), nameOf(f));
  return list;
}
export function removeFrom(items: ZipItem[], chosen: ReadonlySet<string>): ZipItem[] {
  return keep(items, items.filter((i) => !within(keyOf(i), chosen)), chosen);
}
export function moveTo(items: ZipItem[], chosen: ReadonlySet<string>, into: string): ZipItem[] {
  // Only the topmost of what is chosen moves. The rest goes with it.
  const tops = [...chosen].filter((k) => !within(folderOf(k), chosen) && folderOf(k) !== into && !(k.endsWith('/') && into.startsWith(k)));
  if (!tops.length) return items;
  const taken = new Set([...items.map((i) => same(i.path)), ...folders(items).map((f) => same(f.slice(0, -1)))]), to = new Map<string, string>();
  for (const k of tops) { const path = free(into + nameOf(k), taken); taken.add(same(path)); to.set(k, path); }
  const moved = items.map((i) => {
    for (const [k, path] of to) {
      if (keyOf(i) === k) return { ...i, path };
      if (k.endsWith('/') && i.path.startsWith(k)) return { ...i, path: `${path}/${i.path.slice(k.length)}` };
    }
    return i;
  });
  return keep(items, moved, new Set(tops));
}
/** Adds files into a folder. Those of the same name are replaced, or both are kept. */
export function addTo(items: ZipItem[], added: ZipItem[], into: string, clash: 'replace' | 'both'): { items: ZipItem[]; replaced: number } {
  const have = new Set(items.map((i) => same(i.path))), next = added.map((i) => ({ ...i, path: into + i.path }));
  if (clash === 'replace') {
    const ours = new Set(next.filter((i) => !i.folder).map((i) => same(i.path))), left = items.filter((i) => i.folder || !ours.has(same(i.path)));
    return { items: unique([...left, ...next]), replaced: items.length - left.length };
  }
  const out = [...items];
  for (const i of next) {
    const path = i.folder ? i.path : free(i.path, have);
    have.add(same(path));
    out.push({ ...i, path });
  }
  return { items: unique(out), replaced: 0 };
}
export function flatten(items: ZipItem[]): ZipItem[] {
  const taken = new Set<string>();
  return items.filter((i) => !i.folder).map((i) => { const path = free(nameOf(i.path), taken); taken.add(same(path)); return { ...i, path }; });
}

/** Files that Macs and Windows leave behind, which nobody needs in a ZIP. */
export const junk = (items: ZipItem[]) => items.filter((i) => /^__MACOSX(\/|$)/.test(i.path) || (!i.folder && (/^(\.DS_Store|Thumbs\.db|ehthumbs\.db|desktop\.ini)$/i.test(nameOf(i.path)) || nameOf(i.path).startsWith('._'))));
/** Files with the same contents as one before them, by size and checksum. */
export function repeats(items: ZipItem[]): ZipItem[] {
  const seen = new Set<string>();
  return items.filter((i) => { if (i.folder || !i.size || !i.crc) return false; const mark = `${i.size} ${i.crc}`; if (seen.has(mark)) return true; seen.add(mark); return false; });
}
/** Folders with nothing in them. */
export const empties = (items: ZipItem[]) => items.filter((i) => i.folder && !items.some((o) => !o.folder && o.path.startsWith(`${i.path}/`)));
/** What a file takes besides its contents: its name twice and two headers. */
const cost = (i: ZipItem) => i.packed + 200 + 2 * new TextEncoder().encode(i.path).length;
/** Several ZIPs, each under `most` bytes. A file that is too large by itself gets its own. */
export function splitUp(items: ZipItem[], most: number): { parts: ZipItem[][]; large: ZipItem[] } {
  const parts: ZipItem[][] = [], large: ZipItem[] = [];
  let size = Infinity;
  for (const i of items) {
    const next = cost(i);
    if (next > most) large.push(i);
    if (size + next > most) { parts.push([]); size = 22; }
    parts.at(-1)!.push(i);
    size += next;
  }
  return { parts, large };
}
