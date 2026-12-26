export class BodyTooLarge extends Error {}

// Bound actual bytes even for chunked requests with no Content-Length.
export async function boundedBody(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new BodyTooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new BodyTooLarge();
    }
    parts.push(new Uint8Array(value));
  }
  return new Response(new Blob(parts), {
    headers: { "content-type": request.headers.get("content-type") ?? "" },
  });
}
