import { readFile } from 'node:fs/promises';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import type { Page } from '@playwright/test';
import { expect } from './helpers';

/** The page's own file input. Tool panels have more of their own. */
export const openPdfs = (page: Page, ...files: { name: string; buffer: Buffer }[]) =>
  page.locator('input[type=file][hidden]').setInputFiles(files.map((f) => ({ mimeType: '', ...f })));
export const pdfTab = (page: Page) => page.getByRole('tab', { name: /^PDF/ }).click();
export const pages = (page: Page) => page.getByRole('listbox', { name: 'Pages' }).getByRole('option');

/** A PDF with one page for each text, each page a different size. */
/** The words on each page of a PDF, read with pdf.js. */
export async function words(bytes: Buffer, password?: string) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(bytes), password, verbosity: 0 }), doc = await task.promise, out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) out.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(''));
  await task.destroy();
  return out;
}

export async function textPdf(...texts: string[]) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  texts.forEach((text, i) => doc.addPage([300 + i * 10, 400]).drawText(text, { x: 40, y: 340, size: 20, font }));
  return Buffer.from(await doc.save());
}
export const images = async (bytes: Buffer) => (await PDFDocument.load(bytes)).context.enumerateIndirectObjects()
  .map(([, o]) => o).filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'));
export const sizes = async (bytes: Buffer, password?: string) =>
  (await PDFDocument.load(bytes, password === undefined ? {} : { password })).getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
export async function download(page: Page, button: string) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button, exact: true }).click()]);
  return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) };
}
export async function savePdf(page: Page) {
  const saved = await download(page, 'Save');
  expect(saved.name).toMatch(/\.pdf$/);
  return saved;
}
