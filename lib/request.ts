export class RequestBodyTooLargeError extends Error {
  constructor() {
    super("リクエストが大きすぎます");
    this.name = "RequestBodyTooLargeError";
  }
}

export async function readLimitedBody(request: Request, maxBytes: number) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) throw new RequestBodyTooLargeError();

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new RequestBodyTooLargeError();
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readJsonBody<T>(request: Request, maxBytes: number): Promise<T> {
  const body = await readLimitedBody(request, maxBytes);
  return JSON.parse(new TextDecoder().decode(body)) as T;
}
