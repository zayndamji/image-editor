import { describe, expect, it } from 'vitest';
import { addTo, checkName, empties, emptyFolder, expand, flatten, folders, junk, moveTo, removeFrom, rename, repeats, rowsIn, search, splitUp, unique, type ZipItem } from '../../src/lib/zip-edit';

const item = (path: string, size = 10, crc = 0): ZipItem => ({ path, folder: path.endsWith('/'), size, packed: size, date: null, crc, locked: false, odd: false, from: null, ...(path.endsWith('/') && { path: path.slice(0, -1) }) });
const paths = (list: ZipItem[]) => list.map((i) => i.path + (i.folder ? '/' : ''));
const bag = [item('b.txt', 5), item('trip/a.jpg', 100), item('trip/day 2/c.jpg', 200), item('trip/day 2/d.jpg', 1), item('empty/'), item('A.txt', 7)];

describe('looking into a ZIP', () => {
  it('shows one folder at a time, folders first, with what is in them', () => {
    expect(rowsIn(bag, '').map((r) => [r.key, r.size, r.files])).toEqual([['empty/', 0, 0], ['trip/', 301, 3], ['A.txt', 7, 1], ['b.txt', 5, 1]]);
    expect(rowsIn(bag, 'trip/').map((r) => r.name)).toEqual(['day 2', 'a.jpg']);
    expect(folders(bag)).toEqual(['empty/', 'trip/', 'trip/day 2/']);
  });
  it('sorts names with numbers the way people count', () => expect(rowsIn([item('10.txt'), item('9.txt')], '').map((r) => r.name)).toEqual(['9.txt', '10.txt']));
  it('finds files in every folder', () => expect(search(bag, 'D.JP').map((r) => r.key)).toEqual(['trip/day 2/d.jpg']));
  it('takes a chosen folder to mean all in it, and no neighbour with a similar name', () => {
    expect(paths(expand([...bag, item('trip2/x')], new Set(['trip/'])))).toEqual(['trip/a.jpg', 'trip/day 2/c.jpg', 'trip/day 2/d.jpg']);
    expect(paths(expand(bag, new Set(['empty/', 'b.txt'])))).toEqual(['b.txt', 'empty/']);
  });
});

describe('changing a ZIP', () => {
  it('renames a file and a folder with all in it', () => {
    expect(paths(rename(bag, 'b.txt', 'c.md'))).toContain('c.md');
    expect(paths(rename(bag, 'trip/', 'Coast'))).toEqual(['b.txt', 'Coast/a.jpg', 'Coast/day 2/c.jpg', 'Coast/day 2/d.jpg', 'empty/', 'A.txt']);
    expect(paths(rename(bag, 'trip/day 2/', 'x'))).toContain('trip/x/d.jpg');
  });
  it('says why a name cannot be used', () => {
    expect(checkName(bag, 'b.txt', '')).toMatch(/name/);
    expect(checkName(bag, 'b.txt', 'a/b')).toMatch(/slash/);
    expect(checkName(bag, 'b.txt', '..')).toMatch(/name/);
    expect(checkName(bag, 'b.txt', 'a.TXT')).toMatch(/already/);
    expect(checkName(bag, 'trip/', 'empty')).toMatch(/already/);
    expect(checkName(bag, 'b.txt', 'B.txt')).toBe('');
  });
  it('moves files and folders, never over others or into themselves', () => {
    expect(paths(moveTo(bag, new Set(['b.txt', 'trip/day 2/']), 'empty/'))).toEqual(['empty/b.txt', 'trip/a.jpg', 'empty/day 2/c.jpg', 'empty/day 2/d.jpg', 'empty/', 'A.txt']);
    expect(moveTo(bag, new Set(['trip/']), 'trip/day 2/')).toEqual(bag);
    expect(paths(moveTo([item('a.txt'), item('x/a.txt')], new Set(['x/a.txt']), ''))).toEqual(['a.txt', 'a 2.txt', 'x/']);
  });
  it('keeps the folder when its last file goes, and removes folders whole', () => {
    expect(paths(removeFrom([item('x/a.txt'), item('b')], new Set(['x/a.txt'])))).toEqual(['b', 'x/']);
    expect(paths(removeFrom(bag, new Set(['trip/'])))).toEqual(['b.txt', 'empty/', 'A.txt']);
  });
  it('adds files, replacing those of the same name or keeping both', () => {
    const more = [item('B.txt', 99), item('new.txt')];
    expect(addTo(bag, more, '', 'replace')).toMatchObject({ replaced: 1 });
    expect(addTo(bag, more, '', 'replace').items.find((i) => i.path === 'B.txt')!.size).toBe(99);
    expect(paths(addTo(bag, more, '', 'both').items)).toEqual([...paths(bag), 'B 2.txt', 'new.txt']);
    expect(paths(addTo(bag, [item('a.jpg')], 'trip/', 'both').items)).toContain('trip/a 2.jpg');
  });
  it('puts everything into one folder', () => expect(paths(flatten([item('a/x.txt'), item('b/x.txt'), item('c/')]))).toEqual(['x.txt', 'x 2.txt']));
  it('makes the paths of odd archives unique', () => expect(paths(unique([item('a.txt'), item('a.txt'), item('a')]))).toEqual(['a.txt', 'a 2.txt', 'a']));
  it('does not leave a file where a folder of that name is needed', () => expect(paths(unique([item('a'), item('a/b.txt')]))).toEqual(['a 2', 'a/b.txt']));
  it('makes a folder', () => expect(paths(emptyFolder(bag, 'trip/', 'new'))).toContain('trip/new/'));
});

describe('cleaning up and splitting', () => {
  it('knows what computers leave behind', () => {
    const list = [item('__MACOSX/._a.jpg'), item('a.jpg'), item('x/.DS_Store'), item('Thumbs.db'), item('x/desktop.ini'), item('._b'), item('empty/'), item('full/'), item('full/a'), item('.gitignore'), item('thumbs.dbx')];
    expect(paths(junk(list))).toEqual(['__MACOSX/._a.jpg', 'x/.DS_Store', 'Thumbs.db', 'x/desktop.ini', '._b']);
  });
  it('finds folders with no files in them', () => expect(paths(empties([item('a/'), item('a/b/'), item('c/'), item('c/d.txt')]))).toEqual(['a/', 'a/b/']));
  it('finds repeated files by what is in them, and keeps the first', () => {
    const list = [item('a', 5, 1), item('b', 5, 1), item('c', 6, 1), item('d', 0, 0), item('e', 0, 0), item('f', 5, 0), item('g', 5, 0)];
    expect(paths(repeats(list))).toEqual(['b']);
  });
  it('splits into parts under a size, in order', () => {
    const { parts, large } = splitUp([item('a', 400), item('b', 400), item('c', 400), item('d', 5000), item('e', 10), item('x/')], 1300);
    expect(parts.map(paths)).toEqual([['a', 'b'], ['c'], ['d'], ['e', 'x/']]);
    expect(paths(large)).toEqual(['d']);
  });
});
