declare module 'gifenc' {
  export function GIFEncoder(): {
    writeFrame(index: Uint8Array, w: number, h: number, o: { palette: number[][]; delay: number; transparent: boolean; transparentIndex: number; dispose: number; repeat: number }): void;
    finish(): void;
    bytes(): Uint8Array<ArrayBuffer>;
  };
}
declare module 'utif2' {
  const UTIF: { decode(b: ArrayBuffer): any[]; decodeImage(b: ArrayBuffer, page: any): void; toRGBA8(page: any): Uint8Array };
  export default UTIF;
}
declare module 'libheif-js/libheif-wasm/libheif.js' {
  const factory: (options: { wasmBinary: ArrayBuffer }) => any;
  export default factory;
}
