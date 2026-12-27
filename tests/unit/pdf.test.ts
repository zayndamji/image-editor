import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { build, formFields, imagesToPdf, type ShrinkInput } from '../../src/engine/pdf-write';
import { detectFormat } from '../../src/lib/files';
import { exifTurn, imagePage, pageSizes } from '../../src/lib/pdf-layout';
import { everyPages, movePages, pageName, pageScale, parseRanges, removePages, turnPages } from '../../src/lib/pdf-pages';
import { isWinAnsi, numberPlace, numberText, shownSize, toShown, toUser } from '../../src/lib/pdf-marks';
import { unfilter } from '../../src/lib/pdf-pixels';
import { firstState } from '../../src/lib/pdf-state';
import { holds } from './pdf-text';

/** A 1 by 1 white JPEG. */
export const jpeg = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));
const orientation = (n: number) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, n, 0, 0, 0, 0, 0, 0, 0xff, 0xd9]);

describe('images to PDF', () => {
  it('knows a PDF by its first bytes', () => {
    expect(detectFormat(new TextEncoder().encode('%PDF-1.7\n'))).toBe('pdf');
  });
  it('sizes a page for a picture', () => {
    expect(imagePage({ width: 800, height: 600 }, { size: 'image', margin: 0 })).toEqual({ width: 600, height: 450, x: 0, y: 0, w: 600, h: 450 });
    const wide = imagePage({ width: 2000, height: 1000 }, { size: 'a4', margin: 36 });
    expect([wide.width, wide.height]).toEqual([pageSizes.a4[1], pageSizes.a4[0]]); // turned to suit the picture
    expect(wide.w).toBeCloseTo(wide.width - 72);
    expect(wide.y).toBeCloseTo((wide.height - wide.h) / 2);
    expect(imagePage({ width: 100, height: 200 }, { size: 'letter', margin: 18 })).toMatchObject({ width: 612, height: 792 });
    expect(imagePage({ width: 100, height: 100 }, { size: 'image', margin: 18 })).toMatchObject({ width: 111, height: 111, x: 18 });
  });
  it('reads how a camera photo is turned', () => {
    expect(exifTurn(orientation(6))).toBe(6);
    expect(exifTurn(jpeg)).toBe(1);
  });
  it('puts a JPEG in without encoding it again, one page each, in order', async () => {
    const bytes = await imagesToPdf([{ bytes: jpeg, width: 100, height: 50, turn: 1 }, { bytes: jpeg, width: 50, height: 100, turn: 6 }], { size: 'image', margin: 0 });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 75, height: 37.5 });
    const streams = doc.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'));
    expect(streams.every((s) => Buffer.from(s.contents).equals(Buffer.from(jpeg)))).toBe(true);
  });
});

describe('pages to images', () => {
  it('scales a page to a resolution, but never past what a canvas can hold', () => {
    expect(pageScale(612, 792, 144)).toBe(2);
    const huge = pageScale(10_000, 10_000, 600);
    expect(10_000 * huge * 10_000 * huge).toBeLessThanOrEqual(4e7 + 1);
  });
  it('names the pictures so that they sort in page order', () => {
    expect(pageName('report.pdf', 3, 120, 'png')).toBe('report-page-003.png');
    expect(pageName('report.PDF', 1, 1, 'jpg')).toBe('report-page-1.jpg');
  });
});

const made = async (...texts: string[]) => {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  texts.forEach((text, i) => doc.addPage([300 + i * 10, 400]).drawText(text, { x: 40, y: 340, size: 20, font }));
  return doc.save();
};
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth());

describe('arranging pages', () => {
  const state = firstState(5);
  const order = (pages: typeof state.pages) => pages.map((p) => p.index);
  it('moves, turns and deletes pages, never all of them', () => {
    expect(order(movePages(state.pages, new Set([1, 3]), 5))).toEqual([1, 3, 4, 0, 2]);
    expect(order(movePages(state.pages, new Set([5]), 0))).toEqual([4, 0, 1, 2, 3]);
    expect(turnPages(state.pages, new Set([2]), -90)[1].turn).toBe(270);
    expect(order(removePages(state.pages, new Set([2, 3])))).toEqual([0, 3, 4]);
    expect(removePages(state.pages, new Set([1, 2, 3, 4, 5]))).toBe(state.pages);
  });
  it('reads page ranges', () => {
    expect(parseRanges('1-3, 5', 5)).toEqual([[0, 1, 2], [4]]);
    expect(parseRanges(' 4-2 ', 5)).toEqual([[3, 2, 1]]);
    for (const bad of ['', '0', '6', '1-', 'a', '1,,2']) expect(parseRanges(bad, 5)).toBeNull();
    expect(everyPages(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
  });
  it('joins, reorders and turns, and a deleted page leaves no trace', async () => {
    const a = { bytes: await made('alpha', 'bravo', 'charlie') }, b = { bytes: await made('delta') };
    const out = await build([a, b], { pages: [{ id: 4, src: 1, index: 0, turn: 0 }, { id: 3, src: 0, index: 2, turn: 90 }, { id: 1, src: 0, index: 0, turn: 0 }] });
    expect(await widths(out)).toEqual([300, 320, 300]);
    expect((await PDFDocument.load(out)).getPage(1).getRotation().angle).toBe(90);
    for (const word of ['alpha', 'charlie', 'delta']) expect(await holds(out, word)).toBe(true);
    expect(await holds(out, 'bravo')).toBe(false);
  });
  it('drops a link to a deleted page without bringing that page along', async () => {
    const doc = await PDFDocument.load(await made('alpha', 'secretbravo'));
    const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], Dest: [doc.getPage(1).ref, 'Fit'] });
    doc.getPage(0).node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]));
    const out = await build([{ bytes: await doc.save() }], { pages: [{ id: 1, src: 0, index: 0, turn: 0 }] });
    expect(await holds(out, 'secretbravo')).toBe(false);
  });
});

describe('adding things to pages', () => {
  it('turns points between what is seen and what the page stores', () => {
    const box = [10, 20, 310, 420] as const;
    expect(shownSize(box, 90)).toEqual([400, 300]);
    expect(toUser(box, 0, 0, 0)).toEqual([10, 420]);
    expect(toUser(box, 90, 0, 0)).toEqual([10, 20]);
    expect(toUser(box, 180, 0, 0)).toEqual([310, 20]);
    expect(toUser(box, 270, 0, 0)).toEqual([310, 420]);
    for (const turn of [0, 90, 180, 270]) expect(toShown(box, turn, ...toUser(box, turn, 33, 44))).toEqual([33, 44]);
  });
  it('words and places page numbers', () => {
    expect(numberText('n', 3, 9)).toBe('3');
    expect(numberText('page-n-of', 3, 9)).toBe('Page 3 of 9');
    expect(numberPlace('bottom-right', [600, 800], 40, 10, 30)).toEqual([530, 770]);
    expect(numberPlace('top-center', [600, 800], 40, 10, 30)).toEqual([280, 40]);
  });
  it('knows which letters the built-in font has', () => {
    expect(isWinAnsi('Héllo € 1–2\n')).toBe(true);
    expect(isWinAnsi('Łódź')).toBe(false);
  });
  it('writes page numbers, a watermark, text, a drawing and a picture', async () => {
    const out = await build([{ bytes: await made('alpha', 'bravo') }], {
      pages: firstState(2).pages,
      numbers: { position: 'bottom-center', format: 'page-n-of', start: 5, size: 12, margin: 30 },
      watermark: { text: 'DRAFTWORD', size: 60, opacity: 0.3, angle: 45, color: '#ff0000' },
      marks: [
        { id: 1, page: 2, kind: 'text', x: 50, y: 100, turn: 0, text: 'NOTEWORD', size: 14, color: '#000000' },
        { id: 2, page: 1, kind: 'draw', points: [10, 10, 40, 40, 80, 20], width: 3, color: '#0000ff' },
        { id: 3, page: 1, kind: 'picture', x: 100, y: 100, w: 40, h: 20, turn: 0, bytes: jpeg },
      ],
    });
    for (const word of ['Page 5 of 6', 'Page 6 of 6', 'DRAFTWORD', 'NOTEWORD']) expect(await holds(out, word)).toBe(true);
    expect((await PDFDocument.load(out)).context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))).toHaveLength(1);
  });
  it('shrinks large pictures and keeps small results only', async () => {
    const source = await imagesToPdf([{ bytes: jpeg, width: 100, height: 100, turn: 1 }], { size: 'image', margin: 0 });
    const asked: number[] = [];
    const smaller = async (input: ShrinkInput, side: number) => { asked.push(side); return 'jpeg' in input ? { bytes: input.jpeg.slice(0, -2), width: 1, height: 1 } : null; };
    const out = await build([{ bytes: source }], { pages: firstState(1).pages, compress: 'strong' }, smaller);
    expect(asked).toEqual([1000]);
    const image = (await PDFDocument.load(out)).context.enumerateIndirectObjects().map(([, o]) => o).find((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))!;
    expect(image.contents.length).toBe(jpeg.length - 2);
  });
  it('undoes PNG row filters', () => {
    // Two rows of two grey pixels: the first stored as differences from the left, the second from above.
    expect([...unfilter(Uint8Array.from([1, 10, 5, 2, 1, 1]), 2, 1)]).toEqual([10, 15, 11, 16]);
  });
});

/** A file with hidden words in every place a PDF can keep them. */
async function leaky() {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  const one = doc.addPage([300, 400]), two = doc.addPage([300, 400]);
  one.drawText('SECRETPAGE', { x: 40, y: 340, font });
  two.drawText('keptwords', { x: 40, y: 340, font });
  const form = doc.getForm(), field = form.createTextField('who');
  field.setText('SECRETFIELD');
  field.addToPage(one, { x: 40, y: 200, width: 200, height: 20 });
  await doc.flush();
  // A resource list shared by both pages, holding a drawing that only page 1 uses.
  const fontRef = one.node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
  const inside = doc.context.register(doc.context.stream(`BT /F 12 Tf (SECRETSHARED) Tj ET`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 20], Resources: { Font: { F: fontRef.values()[0] } } }));
  const shared = doc.context.register(doc.context.obj({ Font: doc.context.obj(Object.fromEntries([...fontRef.entries(), ...two.node.Resources()!.lookup(PDFName.of('Font'), PDFDict).entries()].map(([k, v]) => [k.decodeText(), v]))), XObject: { Hid: inside } }));
  one.node.set(PDFName.of('Resources'), shared);
  two.node.set(PDFName.of('Resources'), shared);
  one.node.set(PDFName.of('Contents'), doc.context.obj([...one.node.Contents() instanceof PDFArray ? (one.node.Contents() as PDFArray).asArray() : [one.node.get(PDFName.of('Contents'))!], doc.context.register(doc.context.stream('/Hid Do'))]));
  const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 10, 10], Contents: PDFString.of('SECRETNOTE') }));
  two.node.set(PDFName.of('Annots'), doc.context.obj([note]));
  doc.setTitle('SECRETTITLE');
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.stream('<x>SECRETXMP</x>', { Type: 'Metadata', Subtype: 'XML' })));
  await doc.attach(new TextEncoder().encode('SECRETATTACHED'), 'SECRETNAME.txt');
  doc.addJavaScript('go', 'app.alert("SECRETSCRIPT")');
  return doc.save();
}
const hidden = ['SECRETTITLE', 'SECRETXMP', 'SECRETATTACHED', 'SECRETSCRIPT'];

describe('removing what is hidden', () => {
  it('really removes what a box covers, and everything that could keep a copy of it', async () => {
    const bytes = await leaky();
    for (const word of ['SECRETPAGE', 'SECRETSHARED', 'SECRETNOTE', 'SECRETFIELD', ...hidden]) expect(await holds(bytes, word), word).toBe(true);
    const state = { pages: firstState(2).pages, covers: [{ id: 1, page: 1, box: [0, 0, 300, 400] as const }] };
    const out = await build([{ bytes }], state, undefined, { 1: jpeg });
    for (const word of ['SECRETPAGE', 'SECRETSHARED', 'SECRETNOTE', 'SECRETFIELD', ...hidden]) expect(await holds(out, word), word).toBe(false);
    expect(await holds(out, 'keptwords')).toBe(true);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
  });
  it('will not write a covered page without its picture', async () => {
    await expect(build([{ bytes: await leaky() }], { pages: firstState(2).pages, covers: [{ id: 1, page: 1, box: [0, 0, 1, 1] }] })).rejects.toThrow();
  });
  it('removes metadata, attachments and scripts, and leaves the text', async () => {
    const out = await build([{ bytes: await leaky() }], { pages: firstState(2).pages, clean: { metadata: true, attachments: true, scripts: true } });
    for (const word of hidden) expect(await holds(out, word), word).toBe(false);
    for (const word of ['SECRETPAGE', 'keptwords', 'SECRETNOTE']) expect(await holds(out, word), word).toBe(true);
  });
});

async function form() {
  const doc = await PDFDocument.create(), page = doc.addPage([300, 400]), f = doc.getForm();
  f.createTextField('Full name').addToPage(page, { x: 20, y: 340, width: 200, height: 20 });
  f.createCheckBox('Agree').addToPage(page, { x: 20, y: 300, width: 15, height: 15 });
  const radio = f.createRadioGroup('Size');
  radio.addOptionToPage('Small', page, { x: 20, y: 260, width: 15, height: 15 });
  radio.addOptionToPage('Large', page, { x: 60, y: 260, width: 15, height: 15 });
  const list = f.createDropdown('Country');
  list.addOptions(['Norway', 'Japan']);
  list.addToPage(page, { x: 20, y: 220, width: 120, height: 20 });
  return doc.save();
}

describe('forms', () => {
  it('lists the boxes and fills them, keeping them editable', async () => {
    const bytes = await form();
    expect((await formFields({ bytes })).map((f) => [f.name, f.type, f.options])).toEqual([
      ['Full name', 'text', []], ['Agree', 'check', []], ['Size', 'radio', ['Small', 'Large']], ['Country', 'choice', ['Norway', 'Japan']]]);
    const values = { '0/Full name': 'Ada Lovelace', '0/Agree': true, '0/Size': 'Large', '0/Country': 'Japan' };
    for (const pages of [firstState(1).pages, [{ ...firstState(1).pages[0], turn: 90 as const }, { id: 2, src: 1, index: 0, turn: 0 as const }]]) {
      const out = await build([{ bytes }, { bytes: await made('other') }], { pages, values });
      expect((await formFields({ bytes: out })).map((f) => f.value)).toEqual(['Ada Lovelace', true, 'Large', 'Japan']);
    }
  });
  it('says so when the built-in font cannot write an answer', async () => {
    await expect(build([{ bytes: await form() }], { pages: firstState(1).pages, values: { '0/Full name': 'Łódź' } })).rejects.toThrow(/Western European/);
  });
});

describe('passwords', () => {
  const pages = firstState(1).pages;
  const read = async (bytes: Uint8Array, password?: string) => {
    const task = getDocument({ data: bytes.slice(), password, verbosity: 0 });
    try { const page = await (await task.promise).getPage(1); return (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(''); } finally { await task.destroy(); }
  };
  it('locks with AES-256, keeps the lock through edits, and takes it off', async () => {
    const locked = await build([{ bytes: await made('alpha') }], { pages, password: 'pässword' });
    expect(Buffer.from(locked).toString('latin1')).toContain('/AESV3');
    expect(await holds(await made('alpha'), 'alpha')).toBe(true);
    await expect(read(locked)).rejects.toMatchObject({ name: 'PasswordException' });
    expect(await read(locked, 'pässword')).toBe('alpha');
    const source = { bytes: locked, password: 'pässword' };
    const edited = await build([source], { pages: [{ ...pages[0], turn: 90 }] });
    await expect(read(edited)).rejects.toMatchObject({ name: 'PasswordException' });
    expect(await read(edited, 'pässword')).toBe('alpha');
    const open = await build([source], { pages, password: '' });
    expect(Buffer.from(open).toString('latin1')).not.toContain('/Encrypt');
    expect(await read(open)).toBe('alpha');
  });
});
