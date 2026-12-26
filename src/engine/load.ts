/** Reads a codec or model. */
export async function loadPart(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error();
  return r.arrayBuffer();
}
