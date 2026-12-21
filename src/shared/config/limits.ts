export const MAX_USER_DOCUMENTS = 8;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Daily address quota stays at MAX_USER_DOCUMENTS. This caps rows kept for one session
// so a long-lived cookie cannot accumulate an unbounded corpus.
export const MAX_SESSION_DOCUMENTS = 24;

export function sessionDocumentRoom(stored: number, limit = MAX_SESSION_DOCUMENTS) {
  if (stored >= limit) {
    return {
      ok: false as const,
      message: `В одной сессии можно хранить не больше ${limit} документов. Удалите ненужные и загрузите снова.`,
    };
  }
  return { ok: true as const };
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes >= 10 ? megabytes.toFixed(0) : megabytes.toFixed(1)} МБ`;
}

export function formatWhen(iso: string) {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
