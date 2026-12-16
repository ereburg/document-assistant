import { humanizeMessage } from "@/shared/api/errors";

export function uploadDocument(file: File, onProgress?: (ratio: number) => void) {
  return new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body = parseBody(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300 && body && typeof body.id === "string") {
        resolve({ id: body.id });
        return;
      }
      reject(new Error(humanizeMessage(messageOf(body), "Не удалось загрузить файл")));
    };
    xhr.onerror = () => reject(new Error("Нет связи с сервером. Попробуйте ещё раз."));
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

function messageOf(body: { error?: { message?: string } | string } | null) {
  if (!body?.error) return "";
  return typeof body.error === "string" ? body.error : body.error.message ?? "";
}
