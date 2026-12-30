import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkPassword, readLocked, writeZip, type Part, type Source } from '../../src/engine/zip-write';
import { listZip, readEntry } from '../../src/lib/zip';

let dir = '';
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'zip-')); });
afterAll(() => rmSync(dir, { recursive: true }));
const bytes = async (b: Blob) => Buffer.from(await b.arrayBuffer());
const text = async (b: Blob) => (await bytes(b)).toString();
const py = (code: string, ...args: string[]) => execFileSync('python3', ['-I', '-c', `import io,sys,zipfile\n${code}`, ...args], { maxBuffer: 1e8 });
/** Made by Python, which shares nothing with our writer: a program with its rights, a link and a date. */
const source = (): Source => ({ password: '', file: new Blob([py(`b=io.BytesIO()
z=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED)
z.writestr('a.txt','hello '*5000)
i=zipfile.ZipInfo('run.sh',(2001,2,3,4,5,6)); i.external_attr=0o100755<<16; i.create_system=3; z.writestr(i,'echo hi')
i=zipfile.ZipInfo('link'); i.external_attr=0o120777<<16; i.create_system=3; z.writestr(i,'a.txt')
z.writestr('d/','')
z.close()
sys.stdout.buffer.write(b.getvalue())`)]) });
const copies: Part[] = [{ path: 'new/été.txt', folder: false, date: null, from: { zip: 0, index: 0 } }, { path: 'run.sh', folder: false, date: null, from: { zip: 0, index: 1 } }, { path: 'link', folder: false, date: null, from: { zip: 0, index: 2 } }, { path: 'd', folder: true, date: null, from: { zip: 0, index: 3 } }];
const added: Part = { path: 'added.bin', folder: false, date: Date.UTC(2020, 5, 1, 12), from: { file: new Blob([new Uint8Array(3000)]) } };
const info = (b: Buffer) => JSON.parse(py(`import json
z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) if False else zipfile.ZipFile(sys.argv[1])
print(json.dumps({'bad':z.testzip(),'list':[[i.filename,i.file_size,i.compress_type,oct(i.external_attr>>16),list(i.date_time)] for i in z.infolist()],'first':z.read(z.infolist()[0].filename).decode()[:12]}))`, save(b)).toString());
let n = 0;
const save = (b: Buffer) => { const at = join(dir, `${n++}.zip`); writeFileSync(at, b); return at; };

describe('writing a ZIP', () => {
  it('renames without packing again, and keeps rights, links and dates', async () => {
    const from = source(), out = await writeZip([from], [...copies, added], { level: 'keep', password: '' }), made = info(await bytes(out));
    expect(made.bad).toBeNull();
    expect(made.list.map((l: unknown[]) => [l[0], l[1], l[3]])).toEqual([['new/été.txt', 30000, expect.any(String)], ['run.sh', 7, '0o100755'], ['link', 5, '0o120777'], ['d/', 0, expect.any(String)], ['added.bin', 3000, expect.any(String)]]);
    expect(made.list[1][4]).toEqual([2001, 2, 3, 4, 5, 6]);
    expect(made.first).toBe('hello hello ');
    const [a] = await listZip(from.file), [b] = await listZip(out);
    expect(b.compressed).toBe(a.compressed);
  });
  it('packs smaller, or not at all', async () => {
    const small = await writeZip([source()], [...copies, added], { level: 'small', password: '' }), none = await writeZip([source()], [...copies, added], { level: 'none', password: '' });
    expect(info(await bytes(small)).bad).toBeNull();
    expect(none.size).toBeGreaterThan(33_000);
    expect(small.size).toBeLessThan(1500);
    expect((await listZip(none)).every((e) => e.method === 0)).toBe(true);
  });
  it('tells how far it is', async () => {
    const seen: number[] = [];
    await writeZip([source()], [...copies, added], { level: 'keep', password: '' }, (p) => seen.push(p));
    expect(seen.at(-1)).toBe(1);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  });
  it('makes an empty ZIP that opens', async () => expect(await listZip(await writeZip([], [], { level: 'keep', password: '' }))).toEqual([]));
});

describe('passwords', () => {
  const lock = async () => ({ file: await writeZip([source()], [...copies, added], { level: 'keep', password: 'pässword 1' }), password: 'pässword 1' });
  it('locks with AES, which another program opens only with the password', async () => {
    const { file, password } = await lock();
    // Links are left out: libarchive, which bsdtar uses, can't read locked ones.
    const at = save(await bytes(await writeZip([source()], [copies[0], copies[1], added], { level: 'keep', password })));
    const list = await listZip(file);
    expect(list.filter((e) => !e.folder).every((e) => e.encrypted && e.method === 99)).toBe(true);
    expect((await bytes(file)).includes('echo hi')).toBe(false);
    expect(readFileSync(at).includes(password)).toBe(false);
    if (process.platform === 'darwin') {
      expect(execFileSync('bsdtar', ['--passphrase', password, '-xOf', at, 'run.sh']).toString()).toBe('echo hi');
      expect(() => execFileSync('bsdtar', ['--passphrase', 'wrong', '-xOf', at, 'run.sh'], { stdio: 'pipe' })).toThrow();
    }
  });
  it('reads locked files, and refuses a wrong password', async () => {
    const from = await lock(), list = await listZip(from.file);
    expect(await text(await readLocked(from, list[1].index, 1e6))).toBe('echo hi');
    await expect(readLocked({ ...from, password: 'wrong' }, list[1].index, 1e6)).rejects.toThrow(/password/);
    await expect(readLocked(from, list[0].index, 100)).rejects.toThrow(/too large/);
    expect(await checkPassword(from, 1)).toBe(true);
    expect(await checkPassword({ ...from, password: 'no' }, 1)).toBe(false);
  });
  it('unlocks, and locks again with another password, from a locked ZIP', async () => {
    const from = await lock(), open = await writeZip([from], copies, { level: 'keep', password: '' });
    expect(info(await bytes(open)).bad).toBeNull();
    const again = await writeZip([from], copies, { level: 'keep', password: 'two' }), list = await listZip(again);
    expect(await text(await readLocked({ file: again, password: 'two' }, list[1].index, 1e6))).toBe('echo hi');
    await expect(writeZip([{ ...from, password: 'no' }], copies, { level: 'keep', password: '' })).rejects.toThrow(/password/);
  });
  it('reads the old kind of lock, made by the zip command', async () => {
    const f = join(dir, 'old.txt'); writeFileSync(f, 'old secret');
    execFileSync('zip', ['-jqP', 'pw', join(dir, 'old.zip'), f]);
    const from = { file: new Blob([readFileSync(join(dir, 'old.zip'))]), password: 'pw' };
    expect(await text(await readLocked(from, 0, 1e6))).toBe('old secret');
    expect(await checkPassword(from, 0)).toBe(true);
    for (const password of ['a', 'b', 'c', 'd']) expect(await checkPassword({ ...from, password }, 0)).toBe(false);
  });
});

it('lists dates and places in the list', async () => {
  const list = await listZip(source().file);
  expect(list.map((e) => e.index)).toEqual([0, 1, 2, 3]);
  expect(list[1].date).toEqual(new Date(2001, 1, 3, 4, 5, 6));
  expect(await text(await readEntry(source().file, list[1]))).toBe('echo hi');
  expect(statSync(dir).isDirectory()).toBe(true);
});
