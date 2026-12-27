export const MAX_USER_DOCUMENTS = 8;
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
