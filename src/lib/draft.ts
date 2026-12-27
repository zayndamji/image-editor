/** An unsaved text, as kept on the device. */
export interface Draft { name: string; text: string; eol: '\n' | '\r\n'; changed: boolean }

export const packDraft = ({ name, text, eol, changed }: Draft) => JSON.stringify({ name, text, eol, changed });
export function unpackDraft(stored: string | null): Draft | null {
  try {
    const d = JSON.parse(stored ?? '');
    return typeof d.name === 'string' && typeof d.text === 'string' ? { name: d.name, text: d.text, eol: d.eol === '\r\n' ? '\r\n' : '\n', changed: d.changed !== false } : null;
  } catch { return null; }
}
