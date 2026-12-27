import { execFileSync } from 'node:child_process';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cleanPath, isZip, listZip, readEntry, saveName } from '../../src/lib/zip';

const blob = (bytes: Uint8Array) => new Blob([bytes as Uint8Array<ArrayBuffer>]);
const text = async (b: Blob) => Buffer.from(await b.arrayBuffer()).toString();
/** Made by Python's zipfile, which shares nothing with our reader. */
const python = (code: string) => blob(new Uint8Array(execFileSync('python3', ['-I', '-c', `import io,sys,zipfile\nb=io.BytesIO()\n${code}\nsys.stdout.buffer.write(b.getvalue())`], { maxBuffer: 1e8 })));
const made = () => blob(zipSync({ 'a.txt': strToU8('hello '.repeat(1000)), 'folder/b.bin': [new Uint8Array([1, 2, 3]), { level: 0 }], 'folder/ünï.txt': strToU8('x') }));

/** Changes a number in the central directory entry of the first file. */
async function patch(zip: Blob, offset: number, value: number, bytes = 4) {
  const data = Buffer.from(await zip.arrayBuffer()), at = data.indexOf('PK\x01\x02');
  if (bytes === 4) data.writeUInt32LE(value, at + offset); else data.writeUInt16LE(value, at + offset);
  return blob(data);
}

describe('reading a ZIP', () => {
  it('lists what is in it and takes out single files', async () => {
    const zip = made(), list = await listZip(zip);
    expect(list.map((e) => [e.path, e.size, e.folder])).toEqual([['a.txt', 6000, false], ['folder/b.bin', 3, false], ['folder/ünï.txt', 1, false]]);
    expect(list[0].compressed).toBeLessThan(100);
    expect(await text(await readEntry(zip, list[0]))).toBe('hello '.repeat(1000));
    expect([...new Uint8Array(await (await readEntry(zip, list[1])).arrayBuffer())]).toEqual([1, 2, 3]);
  });
  it('reads Python zips, with a comment, folders and data in front', async () => {
    const zip = python("z=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED)\nz.writestr('d/', '')\nz.writestr('d/é.txt', 'abc'*100)\nz.comment=b'PK\\x05\\x06 not the end'\nz.close()");
    const moved = new Blob([new Uint8Array(500), zip]);
    for (const file of [zip, moved]) {
      const list = await listZip(file);
      expect(list.map((e) => [e.path, e.folder])).toEqual([['d', true], ['d/é.txt', false]]);
      expect(await text(await readEntry(file, list[1]))).toBe('abc'.repeat(100));
    }
  });
  it('reads ZIP64, which very large archives use', async () => {
    const zip = python("z=zipfile.ZipFile(b,'w')\nfor i in range(66000): z.writestr(str(i), '')\nz.writestr('last.txt','end')\nz.close()");
    const list = await listZip(zip);
    expect(list).toHaveLength(66001);
    expect(await text(await readEntry(zip, list[66000]))).toBe('end');
  });
  it('knows a ZIP by its first bytes', () => {
    expect(isZip(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(true);
    expect(isZip(new Uint8Array([0x50, 0x4b, 5, 6]))).toBe(true);
    expect(isZip(new Uint8Array([1, 2, 3, 4]))).toBe(false);
  });
});

describe('guarding against bad archives', () => {
  it('stops a file that unpacks to more than it claims', async () => {
    const bomb = await patch(blob(zipSync({ 'bomb': new Uint8Array(5_000_000) })), 24, 100);
    const [entry] = await listZip(bomb);
    await expect(readEntry(bomb, entry)).rejects.toThrow(/damaged/);
  });
  it('refuses a file larger than the limit before unpacking it', async () => {
    const zip = await patch(made(), 24, 3e9);
    await expect(readEntry(zip, (await listZip(zip))[0])).rejects.toThrow(/too large/);
  });
  it('says when a file is encrypted or packed another way', async () => {
    const locked = await patch(made(), 8, 1, 2);
    await expect(readEntry(locked, (await listZip(locked))[0])).rejects.toThrow(/password/);
    const other = await patch(made(), 10, 14, 2);
    await expect(readEntry(other, (await listZip(other))[0])).rejects.toThrow(/not supported/);
  });
  it('notices damaged contents', async () => {
    const zip = await patch(made(), 16, 12345);
    await expect(readEntry(zip, (await listZip(zip))[0])).rejects.toThrow(/damaged/);
  });
  it('gives a plain error for cut-off and random files', async () => {
    const whole = new Uint8Array(await made().arrayBuffer());
    for (let n = 0; n < whole.length; n += 7) await expect(listZip(blob(whole.slice(0, n)))).rejects.toThrow(/ZIP/);
    for (let at = 0; at < whole.length; at += 3) {
      const bad = whole.slice(); bad[at] ^= 0xff;
      try { for (const e of await listZip(blob(bad))) await readEntry(blob(bad), e); } catch (e) { expect((e as Error).message).toMatch(/ZIP|file|password|large|supported/i); }
    }
  });
  it('cleans odd paths', () => {
    expect(cleanPath('../../etc/passwd')).toBe('etc/passwd');
    expect(cleanPath('/abs/./x')).toBe('abs/x');
    expect(cleanPath('C:\\Windows\\..\\a.exe')).toBe('Windows/a.exe');
    expect(cleanPath('a\u0000b\u202Egpj.exe')).toBe('abgpj.exe');
    expect(cleanPath('..')).toBe('');
    expect(saveName('x/con<>:"|?*.txt')).toBe('con_______.txt');
    expect(saveName('..')).toBe('file');
  });
});
