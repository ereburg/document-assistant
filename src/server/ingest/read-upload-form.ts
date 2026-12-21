import "server-only";

import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";

// Multipart boundaries and headers sit outside the file bytes.
export const UPLOAD_BODY_OVERHEAD_BYTES = 64 * 1024;

export class InvalidUploadFormError extends Error {
  constructor() {
    super("Не удалось прочитать форму загрузки.");
  }
}

export async function readUploadForm(request: Request, maxFileBytes: number) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw new InvalidUploadFormError();
  }
  const bytes = await readBodyLimited(request, maxFileBytes + UPLOAD_BODY_OVERHEAD_BYTES);
  try {
    return await new Response(Buffer.from(bytes), { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new InvalidUploadFormError();
  }
}

export { BodyTooLargeError };
