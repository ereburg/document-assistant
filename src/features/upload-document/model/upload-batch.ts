import { MAX_UPLOAD_BYTES } from "@/shared/config/limits";
import { UploadFailure } from "../api/upload-document";

export type UploadRow = {
  operation: string;
  name: string;
  file?: File;
  message: string;
  state: "waiting" | "active" | "accepted" | "failed";
};

export function selectUploads(files: File[], maxBytes = MAX_UPLOAD_BYTES): UploadRow[] {
  return files.map((file) => {
    const operation = crypto.randomUUID();
    const name = file.name;
    return !file.size || file.size > maxBytes
      ? {
          operation,
          name,
          state: "failed",
          message: "Выберите непустой файл размером до " + Math.ceil(maxBytes / 1048576) + " МБ.",
        }
      : { operation, name, file, state: "waiting", message: "В очереди" };
  });
}

// Only the explicitly retried row leaves the failed state. Keep its original
// File and operation together, even when two names happen to be identical.
export function retryUpload(rows: UploadRow[], operation: string): UploadRow[] {
  return rows.map((row) =>
    row.operation === operation && row.file && row.state === "failed"
      ? { ...row, state: "waiting", message: "В очереди" }
      : row,
  );
}

export async function uploadBatch(
  input: UploadRow[],
  send: (file: File, operation: string) => Promise<unknown>,
  changed: (rows: UploadRow[]) => void,
  signal: AbortSignal,
) {
  const rows = [...input];
  const mark = (index: number, patch: Partial<UploadRow>) => {
    rows[index] = { ...rows[index], ...patch };
    changed([...rows]);
  };
  for (const [index, row] of rows.entries()) {
    if (signal.aborted) return;
    if (row.state !== "waiting" || !row.file) continue;
    mark(index, { state: "active", message: "Загрузка…" });
    try {
      await send(row.file, row.operation);
      if (signal.aborted) return;
      mark(index, { state: "accepted", message: "Принят", file: undefined });
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof UploadFailure ? error : undefined;
      const message = error instanceof Error ? error.message : "Не удалось загрузить файл";
      if (failure?.status === 401 || failure?.status === 403) {
        changed([]);
        throw error;
      }
      mark(index, {
        state: "failed",
        message,
        file: failure && !failure.retryable ? undefined : row.file,
      });
      // Stop after a lost connection or rate limit. Never resume on reconnect.
      if (!failure || failure.status === 429 || failure.status === 507) {
        for (const [i, pending] of rows.entries()) {
          if (pending.state === "waiting")
            rows[i] = { ...pending, state: "failed", message: "Загрузка приостановлена" };
        }
        changed([...rows]);
        break;
      }
    }
  }
  return rows;
}
