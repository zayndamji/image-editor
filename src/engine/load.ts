/** Reads a codec or model. In the HTML file these are compressed data inside the page. */
export async function loadPart(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error();
  return url.startsWith('data:application/gzip') ? new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : r.arrayBuffer();
}
