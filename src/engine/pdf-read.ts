/** Shows PDF files with pdf.js. Needs a browser. `assets` is the address of its fonts, character maps and decoders. */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline';

export class Locked extends Error {
  constructor(readonly wrong: boolean) { super(wrong ? 'That password is not right.' : 'This PDF is locked with a password.'); }
}
export class Damaged extends Error {
  constructor() { super('This PDF is damaged and could not be opened.'); }
}

export interface PageInfo {
  /** The visible rectangle of the page, in its own coordinates. */
  box: [number, number, number, number];
  /** The turn the file asks for, in degrees clockwise. */
  rotate: number;
}
export interface Reader {
  pages: PageInfo[];
  doc: pdfjs.PDFDocumentProxy;
  /** Draws a page, from 0. See `drawPage`. */
  draw(index: number, canvas: HTMLCanvasElement | OffscreenCanvas, scale: number, turn?: number): Drawn;
  /** Shows these answers in the form boxes, by box name, when pages are drawn. A radio group takes the place of its choice. */
  fill(values: [string, string | number | boolean][]): Promise<void>;
  /** The text of a page, from 0, line by line. */
  text(index: number): Promise<string>;
  close(): void;
}

export async function readPdf(bytes: Uint8Array, assets: string, password?: string): Promise<Reader> {
  const port = new PdfWorker(), worker = new pdfjs.PDFWorker({ port } as unknown as ConstructorParameters<typeof pdfjs.PDFWorker>[0]);
  const task = pdfjs.getDocument({
    data: bytes.slice(), password, worker,
    cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/`,
    // The page fetches these, so that the offline copy answers in every browser.
    useWorkerFetch: false,
    // Fonts the file doesn't carry come from ours, read as bytes. A link to one would be blocked by the page's policy.
    useSystemFonts: false,
    // Keeps a bad file from asking for enormous bitmaps.
    maxImageSize: 2 ** 26,
  });
  const close = () => { void task.destroy().catch(() => {}).finally(() => { worker.destroy(); port.terminate(); }); };
  try {
    const doc = await task.promise, pages: PageInfo[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push({ box: page.view as PageInfo['box'], rotate: page.rotate });
    }
    let filled: string[] = [];
    const fill: Reader['fill'] = async (values) => {
      const boxes = values.length ? await doc.getFieldObjects() : null, storage = doc.annotationStorage;
      for (const id of filled) storage.remove(id);
      filled = [];
      for (const [name, value] of values) {
        const found = (boxes as Map<string, { id: string; type?: string }[]> | null)?.get(name) ?? [], widgets = found.filter((w) => w.type);
        widgets.forEach((w, i) => { filled.push(w.id); storage.setValue(w.id, { value: typeof value === 'number' ? i === value : value }); });
      }
    };
    const text: Reader['text'] = async (index) => (await (await doc.getPage(index + 1)).getTextContent()).items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('');
    const reader: Reader = { pages, doc, close, fill, text, draw: (index, canvas, scale, turn) => drawPage(reader, index, canvas, scale, turn) };
    return reader;
  } catch (e) {
    close();
    if (e instanceof Error && e.name === 'PasswordException') throw new Locked((e as { code?: number }).code === 2);
    throw new Damaged();
  }
}

export interface Drawn { done: Promise<void>; stop(): void }
/**
 * Draws one page, from 0, into a canvas. `turn` is added to the page's own turn, and `scale` is in pixels per point.
 * Filled form values that are not yet in the file are drawn too.
 */
export function drawPage(reader: Reader, index: number, canvas: HTMLCanvasElement | OffscreenCanvas, scale: number, turn = 0): Drawn {
  let task: pdfjs.RenderTask | undefined, stopped = false;
  const done = (async () => {
    const page = await reader.doc.getPage(index + 1);
    if (stopped) return;
    const viewport = page.getViewport({ scale, rotation: (page.rotate + turn) % 360 });
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    task = page.render({ canvas: canvas as HTMLCanvasElement, viewport, background: '#fff', annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE });
    try { await task.promise; } catch (e) { if (!stopped) throw e; }
  })();
  return { done, stop: () => { stopped = true; task?.cancel(); } };
}
