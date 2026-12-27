// The TIFF reader looks for this as a global when it is bundled, and without it can't open TIFFs packed with Deflate.
// Import this before utif2.
import * as pako from 'pako';

(globalThis as unknown as { pako: unknown }).pako = pako;
