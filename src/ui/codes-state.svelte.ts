import type { Contact, Drawing, Level, Wifi } from '../lib/codes';
import type { Found } from '../engine/read-codes';

export type Kind = 'text' | 'link' | 'wifi' | 'contact' | 'code128' | 'ean13';

/** What the code tool has on screen. Kept only while the page is open. */
class Codes {
  mode = $state<'make' | 'read'>('make');
  kind = $state<Kind>('text');
  text = $state('');
  link = $state('');
  number = $state('');
  barcode = $state('');
  wifi = $state<Wifi>({ name: '', password: '', security: 'WPA', hidden: false });
  contact = $state<Contact>({ name: '', phone: '', email: '', organization: '', link: '', address: '' });
  width = $state(800);
  level = $state<Level>('M');
  dark = $state('#000000');
  light = $state('#ffffff');
  /** The code library, loaded when the tool is first shown. */
  lib = $state.raw<typeof import('../lib/codes') | null>(null);
  /** The codes read from one image. */
  read = $state.raw<{ id: string; found: Found[] } | null>(null);

  load() { if (!this.lib) void import('../lib/codes').then((lib) => (this.lib = lib)); }

  /** The code for what is typed, or why there is none. */
  get made(): { drawing?: Drawing; note: string; empty?: boolean } {
    const lib = this.lib;
    if (!lib) return { note: '', empty: true };
    const { kind } = this;
    const typed = kind === 'wifi' ? this.wifi.name : kind === 'contact' ? this.contact.name : kind === 'ean13' ? this.number : kind === 'code128' ? this.barcode : kind === 'link' ? this.link : this.text;
    if (!typed.trim()) return { note: '', empty: true };
    try {
      const drawing = kind === 'code128' ? lib.code128(this.barcode) : kind === 'ean13' ? lib.ean13(this.number)
        : lib.qr(kind === 'wifi' ? lib.wifi(this.wifi) : kind === 'contact' ? lib.contact(this.contact) : typed, this.level);
      return { drawing, note: '' };
    } catch (e) { return { note: (e as Error).message }; }
  }
  get svg() {
    const { drawing } = this.made;
    return drawing ? this.lib!.toSvg(drawing, { width: this.width, dark: this.dark, light: this.light }) : '';
  }
  /** The size of the PNG, whose modules are whole pixels. */
  get pixels() {
    const { drawing } = this.made;
    if (!drawing) return null;
    const k = this.lib!.scaleFor(drawing, this.width);
    return { w: drawing.w * k, h: drawing.h * k, k };
  }
}
export const codes = new Codes();
