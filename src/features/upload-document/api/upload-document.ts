import { MAX_UPLOAD_BYTES } from "@/shared/config/limits";
import { uploadFailureMessage } from "@/shared/api/errors";

export function uploadDocument(file: File, onProgress?: (ratio: number) => void) {
  if (file.size <= 0) return Promise.reject(new Error("Файл пустой. Выберите PDF, DOCX или Markdown."));
  if (file.size > MAX_UPLOAD_BYTES)
    return Promise.reject(new Error("Файл больше 10 МБ. Выберите документ до 10 МБ."));

  return new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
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
      reject(new Error(uploadFailureMessage(xhr.status, xhr.responseText)));
    };
    xhr.onerror = () => reject(new Error("Нет связи с сервером. Попробуйте ещё раз."));
    xhr.ontimeout = () => reject(new Error("Сервер не ответил вовремя. Попробуйте ещё раз."));
    const form = new FormData();
    form.set("file", file);
    xhr.send(form);
  });
}

function parseBody(raw: string): { id?: string; error?: { message?: string } | string } | null {
  try {
    return JSON.parse(raw) as { id?: string; error?: { message?: string } | string };
  } catch {
    return null;
  }
}
