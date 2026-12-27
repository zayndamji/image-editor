/** Writes PDF files with pdf-lib. Bytes in and bytes out, so it runs in a worker, in Node or in another project. */
import { concatTransformationMatrix, decodePDFRawStream, degrees, drawObject, EncryptedPDFError, LineCapStyle, PDFArray, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField, PDFName, PDFNumber, PDFRawStream, PDFStream, popGraphicsState, pushGraphicsState, rgb, StandardFonts, type PDFContentStream, type PDFObject, type PDFPage, type PDFRef } from '@cantoo/pdf-lib';
import { isWinAnsi, numberPlace, numberText, offset, shownSize, toUser, watermarkSize, type Box } from '../lib/pdf-marks';
import { unfilter } from '../lib/pdf-pixels';
import { stripMetadata } from '../lib/metadata';
import { levels, type Clean, type FormField, type PdfState } from '../lib/pdf-state';
import { imagePage, placeTurned, type PageSize } from '../lib/pdf-layout';

export interface Picture {
  bytes: Uint8Array;
  /** As seen, after any EXIF turn. */
  width: number; height: number;
  turn: number;
}

/** One page for each picture. A JPEG goes in as it is, and anything else must be a PNG. */
export async function imagesToPdf(pictures: Picture[], options: { size: PageSize; margin: number }): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  for (const picture of pictures) {
    const jpeg = picture.bytes[0] === 0xff && picture.bytes[1] === 0xd8;
    const image = jpeg ? await doc.embedJpg(picture.bytes) : await doc.embedPng(picture.bytes);
    const at = imagePage(picture, options), page = doc.addPage([at.width, at.height]);
    const name = page.node.newXObject('Picture', image.ref);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...placeTurned(picture.turn, at.x, at.y, at.w, at.h)), drawObject(name), popGraphicsState());
  }
  return await doc.save() as Uint8Array<ArrayBuffer>;
}

export interface PdfSource { bytes: Uint8Array; password?: string }
export type ShrinkInput = { jpeg: Uint8Array } | { rgba: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };
/** Encodes a picture as a JPG no longer than `side` pixels. The caller has the image codecs, so this file needs none. */
export type Shrink = (input: ShrinkInput, side: number, quality: number) => Promise<{ bytes: Uint8Array; width: number; height: number } | null>;

const name = (n: string) => PDFName.of(n);
/** What makes up a page's content. Without these an object that still points at it has nothing to carry along. */
const content = ['Contents', 'Resources', 'Annots', 'Thumb', 'PieceInfo', 'Metadata', 'AA', 'B'];

async function load(source: PdfSource) {
  try {
    return { doc: await PDFDocument.load(source.bytes, { updateMetadata: false }), locked: false };
  } catch (e) {
    if (!(e instanceof EncryptedPDFError)) throw e;
    // A file locked only against changes opens with an empty password.
    return { doc: await PDFDocument.load(source.bytes, { updateMetadata: false, password: source.password ?? '' }), locked: true };
  }
}
const annots = (page: PDFPage) => (page.node.Annots()?.asArray() ?? []).map((ref) => ({ ref: ref as PDFRef, dict: page.doc.context.lookupMaybe(ref, PDFDict) })).filter((a) => a.dict);

/** Takes off what would pull other pages into a copy: links within the file, and pointers from a note back to its page. */
function detach(page: PDFPage) {
  const keep = annots(page).filter(({ dict }) => {
    dict!.delete(name('P'));
    if (dict!.get(name('Subtype')) !== name('Link')) return true;
    const action = dict!.lookupMaybe(name('A'), PDFDict);
    return !dict!.has(name('Dest')) && action?.get(name('S')) !== name('GoTo');
  });
  if (page.node.Annots()) page.node.set(name('Annots'), page.doc.context.obj(keep.map((a) => a.ref)));
  for (const key of ['B', 'PieceInfo', 'Thumb', 'StructParents']) page.node.delete(name(key));
}

/** Keeps form fields fillable in a new file: lists the top field of every box on a page. */
function listFields(out: PDFDocument, from: PDFDocument) {
  const fields = new Set<PDFRef>();
  for (const page of out.getPages()) for (const { ref, dict } of annots(page)) {
    dict!.set(name('P'), page.ref);
    if (dict!.get(name('Subtype')) !== name('Widget')) continue;
    let top = ref, at = dict!;
    for (let parent = at.get(name('Parent')), depth = 0; parent && depth < 30; parent = at.get(name('Parent')), depth++) {
      top = parent as PDFRef;
      at = out.context.lookup(parent, PDFDict);
    }
    if (at.has(name('T'))) fields.add(top);
  }
  if (!fields.size) return;
  const form = out.context.obj({ Fields: [...fields] }), old = from.catalog.lookupMaybe(name('AcroForm'), PDFDict);
  const appearance = old?.get(name('DA'));
  if (appearance) form.set(name('DA'), appearance.clone(out.context));
  out.catalog.set(name('AcroForm'), out.context.register(form));
  // Fields draw their text with the form's fonts.
  out.getForm();
}

const color = (hex: string) => rgb(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));

/** Draws page numbers, the watermark and the marks on top of each page. */
async function decorate(doc: PDFDocument, state: PdfState) {
  const { marks = [], numbers, watermark } = state;
  if (!marks.length && !numbers && !watermark) return;
  const font = await doc.embedFont(StandardFonts.Helvetica), pages = doc.getPages(), total = pages.length;
  const latin = (text: string) => { if (!isWinAnsi(text)) throw new Error('The built-in PDF font has only Western European letters. Change the text.'); };
  const pictures = new Map<Uint8Array, Awaited<ReturnType<PDFDocument['embedPng']>>>();
  for (const [i, page] of pages.entries()) {
    const turn = ((page.getRotation().angle % 360) + 360) % 360, crop = page.getCropBox();
    const box: Box = [crop.x, crop.y, crop.x + crop.width, crop.y + crop.height], size = shownSize(box, turn);
    for (const mark of marks) {
      if (mark.page !== state.pages[i].id) continue;
      if (mark.kind === 'text') {
        latin(mark.text);
        page.drawText(mark.text, { x: mark.x, y: mark.y, size: mark.size, font, color: color(mark.color), rotate: degrees(mark.turn), lineHeight: mark.size * 1.2 });
      } else if (mark.kind === 'draw') {
        const path = mark.points.reduce((d, v, j) => (j % 2 ? d : `${d}${j ? 'L' : 'M'}${v} ${-mark.points[j + 1]}`), '');
        page.drawSvgPath(mark.points.length === 2 ? `${path}l0.01 0` : path, { x: 0, y: 0, borderColor: color(mark.color), borderWidth: mark.width, borderLineCap: LineCapStyle.Round });
      } else {
        let image = pictures.get(mark.bytes);
        if (!image) pictures.set(mark.bytes, image = mark.bytes[0] === 0xff ? await doc.embedJpg(mark.bytes) : await doc.embedPng(mark.bytes));
        const [x, y] = offset(mark.x, mark.y, mark.turn, -mark.w / 2, -mark.h / 2);
        page.drawImage(image, { x, y, width: mark.w, height: mark.h, rotate: degrees(mark.turn) });
      }
    }
    if (watermark?.text) {
      latin(watermark.text);
      // Centred on the page, rising to the right as seen.
      const points = watermarkSize(watermark.size, font.widthOfTextAtSize(watermark.text, watermark.size), watermark.angle, size);
      const width = font.widthOfTextAtSize(watermark.text, points), a = watermark.angle * Math.PI / 180;
      const along = -width / 2, down = points * 0.35;
      const [x, y] = toUser(box, turn, size[0] / 2 + along * Math.cos(a) + down * Math.sin(a), size[1] / 2 - along * Math.sin(a) + down * Math.cos(a));
      page.drawText(watermark.text, { x, y, size: points, font, color: color(watermark.color), opacity: watermark.opacity, rotate: degrees(turn + watermark.angle) });
    }
    if (numbers) {
      const text = numberText(numbers.format, numbers.start + i, numbers.start + total - 1);
      const [x, y] = toUser(box, turn, ...numberPlace(numbers.position, size, font.widthOfTextAtSize(text, numbers.size), numbers.size, numbers.margin));
      page.drawText(text, { x, y, size: numbers.size, font, rotate: degrees(turn) });
    }
  }
}

/** Re-encodes the pictures inside as smaller JPGs, keeping each only when it saves space. */
async function shrinkPictures(doc: PDFDocument, level: { side: number; quality: number }, shrink: Shrink) {
  const { context } = doc, objects = context.enumerateIndirectObjects();
  const get = (dict: PDFDict, key: string) => dict.lookup(name(key));
  const number = (dict: PDFDict, key: string) => { const v = get(dict, key); return v instanceof PDFNumber ? v.asNumber() : 0; };
  // A picture that says how see-through another is must stay grey.
  const masks = new Set(objects.map(([, o]) => (o instanceof PDFRawStream ? o.dict.get(name('SMask')) : undefined)).filter(Boolean).map(String));
  for (const [ref, object] of objects) {
    if (!(object instanceof PDFRawStream) || masks.has(String(ref))) continue;
    const { dict } = object;
    if (dict.get(name('Subtype')) !== name('Image') || dict.has(name('ImageMask')) || dict.has(name('Mask')) || dict.has(name('Decode')) || number(dict, 'BitsPerComponent') !== 8) continue;
    const space = get(dict, 'ColorSpace');
    let channels = space === name('DeviceRGB') ? 3 : space === name('DeviceGray') ? 1 : 0;
    if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) channels = number((space.lookup(1) as PDFRawStream).dict, 'N');
    if (channels !== 1 && channels !== 3) continue;
    let filter = get(dict, 'Filter');
    if (filter instanceof PDFArray && filter.size() === 1) filter = filter.lookup(0);
    const width = number(dict, 'Width'), height = number(dict, 'Height');
    let input: ShrinkInput;
    if (filter === name('DCTDecode')) input = { jpeg: object.contents };
    else if (filter === name('FlateDecode') && width * height <= 4e7) {
      const parms = get(dict, 'DecodeParms'), predictor = parms instanceof PDFDict ? number(parms, 'Predictor') : 1;
      if (predictor > 1 && predictor < 10) continue;
      let data: Uint8Array = decodePDFRawStream(object).decode();
      if (predictor >= 10) data = unfilter(data, width * channels, channels);
      if (data.length < width * height * channels) continue;
      const rgba = new Uint8ClampedArray(width * height * 4);
      for (let i = 0, j = 0; i < width * height; i++, j += channels) {
        rgba[i * 4] = data[j]; rgba[i * 4 + 1] = data[j + (channels === 3 ? 1 : 0)]; rgba[i * 4 + 2] = data[j + (channels === 3 ? 2 : 0)]; rgba[i * 4 + 3] = 255;
      }
      input = { rgba, width, height };
    } else continue;
    const made = await shrink(input, level.side, level.quality);
    if (!made || made.bytes.length >= object.contents.length) continue;
    const next = dict.clone(context);
    for (const key of ['DecodeParms', 'Length']) next.delete(name(key));
    next.set(name('Filter'), name('DCTDecode'));
    next.set(name('ColorSpace'), name('DeviceRGB'));
    next.set(name('Width'), PDFNumber.of(made.width));
    next.set(name('Height'), PDFNumber.of(made.height));
    context.assign(ref, PDFRawStream.of(next, made.bytes));
  }
}

/** The names a content stream uses, such as the pictures and fonts it draws with. */
function namesIn(streams: PDFObject[], into = new Set<string>()): Set<string> {
  for (const stream of streams) {
    if (!(stream instanceof PDFStream)) continue;
    const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : (stream as PDFContentStream).getUnencodedContents();
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    for (const [, n] of text.matchAll(/\/([^\s\x00\[\]<>(){}\/%]+)/g)) into.add(n.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
  }
  return into;
}

/**
 * A resource list holding only what the content uses. Pages often share one list,
 * so without this a picture from a removed page would come along with another page.
 */
function onlyUsed(doc: PDFDocument, resources: PDFDict, used: Set<string>, seen = new Map<PDFRef, PDFRef>()): PDFDict {
  const { context } = doc, out = context.obj({});
  for (const [kind, value] of resources.entries()) {
    const table = context.lookup(value);
    if (!(table instanceof PDFDict)) { out.set(kind, value); continue; }
    const kept = context.obj({});
    // A drawing without a list of its own uses the page's, which can bring in more names.
    for (let size = -1; size !== used.size;) {
      size = used.size;
      for (const [key, ref] of table.entries()) {
        const item = context.lookup(ref);
        if (!used.has(key.decodeText()) || kept.has(key)) continue;
        if (!(item instanceof PDFRawStream) || !(ref as PDFRef).objectNumber || kind === name('Font')) { kept.set(key, ref); continue; }
        const own = item.dict.lookupMaybe(name('Resources'), PDFDict);
        if (!own) { if (item.dict.get(name('Subtype')) !== name('Image')) namesIn([item], used); kept.set(key, ref); continue; }
        let copy = seen.get(ref as PDFRef);
        if (!copy) {
          const dict = item.dict.clone(context);
          copy = context.nextRef();
          seen.set(ref as PDFRef, copy);
          dict.set(name('Resources'), onlyUsed(doc, own, namesIn([item]), seen));
          context.assign(copy, PDFRawStream.of(dict, item.contents));
        }
        kept.set(key, copy);
      }
    }
    out.set(kind, kept);
  }
  return out;
}

function prune(doc: PDFDocument, page: PDFPage) {
  const resources = page.node.Resources();
  if (!resources) return;
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)!) : contents ? [contents] : [];
  page.node.set(name('Resources'), onlyUsed(doc, resources, namesIn(streams)));
}

/** Takes scripts, attached files and hidden descriptions off a page and its notes. */
function scrub(page: PDFPage, clean: Clean) {
  const { node } = page, { context } = page.doc;
  if (clean.metadata) for (const key of ['Metadata', 'PieceInfo', 'Thumb']) node.delete(name(key));
  if (clean.scripts) node.delete(name('AA'));
  const keep = annots(page).filter(({ dict }) => {
    const type = dict!.get(name('Subtype'));
    if (clean.attachments && type === name('FileAttachment')) return false;
    if (clean.scripts) {
      dict!.delete(name('AA'));
      const action = dict!.lookupMaybe(name('A'), PDFDict)?.get(name('S'));
      if (action && action !== name('URI')) dict!.delete(name('A'));
    }
    if (clean.metadata) dict!.delete(name('Metadata'));
    return true;
  });
  if (node.Annots()) node.set(name('Annots'), context.obj(keep.map((a) => a.ref)));
}

/** Camera details and places kept inside pictures, and descriptions attached to them. */
function scrubPictures(doc: PDFDocument) {
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.get(name('Subtype')) !== name('Image')) continue;
    object.dict.delete(name('Metadata'));
    if (object.dict.lookup(name('Filter')) === name('DCTDecode')) {
      const bytes = stripMetadata(object.contents, 'jpeg');
      if (bytes.length < object.contents.length) doc.context.assign(ref, PDFRawStream.of(object.dict.clone(doc.context), bytes));
    }
  }
}

/** The boxes a person can fill in. Buttons and signature boxes are left out. */
export async function formFields(source: PdfSource): Promise<FormField[]> {
  const { doc } = await load(source);
  if (!doc.catalog.has(name('AcroForm'))) return [];
  return doc.getForm().getFields().flatMap((field): FormField[] => {
    if (field.isReadOnly()) return [];
    const base = { name: field.getName(), options: [] as string[], multiline: false };
    if (field instanceof PDFTextField) return [{ ...base, type: 'text', value: field.getText() ?? '', multiline: field.isMultiline(), most: field.getMaxLength() }];
    if (field instanceof PDFCheckBox) return [{ ...base, type: 'check', value: field.isChecked() }];
    if (field instanceof PDFRadioGroup) return [{ ...base, type: 'radio', value: field.getSelected() ?? '', options: field.getOptions() }];
    if (field instanceof PDFDropdown || field instanceof PDFOptionList) return [{ ...base, type: 'choice', value: field.getSelected()[0] ?? '', options: field.getOptions() }];
    return [];
  });
}

function fill(doc: PDFDocument, src: number, values: Record<string, string | boolean>) {
  const mine = Object.entries(values).filter(([key]) => key.startsWith(`${src}/`));
  if (!mine.length) return;
  const form = doc.getForm();
  for (const [key, value] of mine) {
    const field = form.getFieldMaybe(key.slice(key.indexOf('/') + 1));
    if (typeof value === 'string' && !isWinAnsi(value)) throw new Error('The built-in PDF font has only Western European letters. Change the answer.');
    if (field instanceof PDFTextField) field.setText(String(value));
    else if (field instanceof PDFCheckBox) { if (value) field.check(); else field.uncheck(); }
    else if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) { if (value) field.select(String(value)); else field.clear(); }
  }
  form.updateFieldAppearances();
}

/** The file with its pages arranged and decorated as the state says. */
export async function build(sources: PdfSource[], state: PdfState, shrink?: Shrink, pictures: Record<number, Uint8Array> = {}): Promise<Uint8Array<ArrayBuffer>> {
  const covered = new Set((state.covers ?? []).map((c) => c.page));
  const redacting = state.pages.some((p) => covered.has(p.id));
  // Never fall back to the original page: without its picture, a covered page can't be written.
  if (state.pages.some((p) => covered.has(p.id) && !pictures[p.id])) throw new Error('A covered page could not be turned into a picture.');
  const clean: Clean = redacting ? { metadata: true, attachments: true, scripts: true } : state.clean ?? { metadata: false, attachments: false, scripts: false };
  const loaded = await Promise.all(sources.map(load));
  loaded.forEach(({ doc }, src) => fill(doc, src, state.values ?? {}));
  const first = loaded[0].doc, count = first.getPageCount();
  const asItWas = !redacting && !Object.values(clean).some(Boolean) && sources.length === 1 && !loaded[0].locked && state.pages.length === count && state.pages.every((p, i) => p.src === 0 && p.index === i);
  const turn = (page: PDFPage, by: number) => { if (by) page.setRotation(degrees((page.getRotation().angle + by) % 360)); };
  const finish = async (doc: PDFDocument) => {
    if (state.compress && shrink) await shrinkPictures(doc, levels[state.compress], shrink);
    await decorate(doc, state);
    const password = state.password ?? sources[0].password;
    if (password) doc.encrypt({ userPassword: password, ownerPassword: password, algorithm: 'AES-256' });
    return await doc.save() as Uint8Array<ArrayBuffer>;
  };
  if (asItWas) {
    first.getPages().forEach((page, i) => turn(page, state.pages[i].turn));
    return finish(first);
  }
  // Otherwise a new file is made of copies, so that nothing of a page left out goes with it.
  const out = await PDFDocument.create({ updateMetadata: false });
  const copies = new Map<string, PDFPage>();
  for (const [src, { doc }] of loaded.entries()) {
    const refs = state.pages.filter((p) => p.src === src), wanted = refs.map((p) => p.index), pages = doc.getPages();
    // Filled form values are drawn into the pages before the form boxes go.
    if (redacting && doc.catalog.has(name('AcroForm'))) {
      try { doc.getForm().flatten(); } catch { throw new Error('This form could not be flattened, so the file was not redacted.'); }
    }
    pages.forEach((page, i) => {
      const ref = refs.find((p) => p.index === i);
      if (!ref || covered.has(ref.id)) {
        // An empty list of its own, so that none is inherited from the page tree.
        for (const key of content) page.node.delete(name(key));
        page.node.set(name('Resources'), doc.context.obj({}));
        return;
      }
      detach(page);
      scrub(page, clean);
      if (redacting) for (const key of ['Annots', 'Thumb', 'PieceInfo', 'Metadata', 'AA', 'StructParents']) page.node.delete(name(key));
      try { prune(doc, page); } catch (e) { if (redacting) throw new Error(`A page could not be checked for leftovers, so the file was not redacted. ${e instanceof Error ? e.message : ''}`); }
    });
    (await out.copyPages(doc, wanted)).forEach((page, i) => copies.set(`${src}/${wanted[i]}`, page));
  }
  for (const ref of state.pages) {
    const page = out.addPage(copies.get(`${ref.src}/${ref.index}`)!);
    if (covered.has(ref.id)) {
      // The page is now its picture and nothing else, the same size as it was.
      const { x, y, width, height } = page.getCropBox();
      page.setMediaBox(x, y, width, height);
      const image = await out.embedJpg(pictures[ref.id]);
      page.drawImage(image, { x, y, width, height });
    }
    turn(page, ref.turn);
  }
  if (!redacting) listFields(out, first);
  if (!clean.metadata) {
    if (first.getTitle()) out.setTitle(first.getTitle()!);
    if (first.getAuthor()) out.setAuthor(first.getAuthor()!);
  } else scrubPictures(out);
  return finish(out);
}
