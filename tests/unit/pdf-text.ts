import { decodePDFRawStream, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';

/** Everything readable in a PDF: the file as it is, and every stream and object in it decompressed. */
export async function everything(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, password: '' });
  const parts = [Buffer.from(bytes).toString('latin1')];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    parts.push(String(object));
    if (object instanceof PDFRawStream) {
      try { parts.push(Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')); } catch { parts.push(Buffer.from(object.contents).toString('latin1')); }
    }
  }
  return parts.join('\n');
}
/** Whether a word is anywhere in it, as letters, as the hex PDF writes text in, or as UTF-16. */
export async function holds(bytes: Uint8Array, word: string): Promise<boolean> {
  const all = await everything(bytes), hex = Buffer.from(word, 'latin1').toString('hex'), wide = Buffer.from(word, 'utf16le').swap16();
  return all.includes(word) || all.toLowerCase().includes(hex) || all.includes(wide.toString('latin1')) || all.toLowerCase().includes(wide.toString('hex'));
}
