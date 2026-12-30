import { MAX_UPLOAD_BYTES } from "@/shared/config/limits";
import { uploadFailureMessage } from "@/shared/api/errors";

export class UploadFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export function uploadDocument(
  file: File,
  onProgress?: (ratio: number) => void,
  attempt?: { operation: string; owner?: string; signal: AbortSignal },
) {
  if (file.size <= 0) return Promise.reject(new Error("Файл пустой. Выберите PDF, DOCX или Markdown."));
  if (file.size > MAX_UPLOAD_BYTES)
    return Promise.reject(new Error("Файл больше 10 МБ. Выберите документ до 10 МБ."));

  return new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    if (attempt) {
      attempt.signal.throwIfAborted();
      xhr.setRequestHeader("Idempotency-Key", attempt.operation);
      if (attempt.owner) xhr.setRequestHeader("X-Workspace-Owner", attempt.owner);
      const cancel = () => xhr.abort();
      attempt.signal.addEventListener("abort", cancel, { once: true });
      xhr.onloadend = () => attempt.signal.removeEventListener("abort", cancel);
      xhr.onabort = () => reject(new DOMException("Загрузка отменена", "AbortError"));
    }
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body = parseBody(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300 && body && typeof body.id === "string") {
        resolve({ id: body.id });
        return;
      }
      const code = typeof body?.error === "object" ? body.error?.code : undefined;
      const retryable =
        xhr.status >= 500 ||
        xhr.status === 408 ||
        xhr.status === 429 ||
        code === "upload_pending" ||
        code === "upload_failed" ||
        (xhr.status >= 200 && xhr.status < 300);
      reject(new UploadFailure(uploadFailureMessage(xhr.status, xhr.responseText), xhr.status, retryable));
    };
    xhr.onerror = () => reject(new Error("Нет связи с сервером. Попробуйте ещё раз."));
    xhr.ontimeout = () => reject(new Error("Сервер не ответил вовремя. Попробуйте ещё раз."));
    const form = new FormData();
    form.set("file", file);
    xhr.send(form);
  });
}

function parseBody(
  raw: string,
): { id?: string; error?: { message?: string; code?: string } | string } | null {
  try {
    return JSON.parse(raw) as { id?: string; error?: { message?: string; code?: string } | string };
  } catch {
    return null;
  }
}
