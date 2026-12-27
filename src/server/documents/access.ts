import "server-only";

export type DocumentAccess = {
  userId: string;
  isDemoCorpus?: boolean;
  status?: string;
};

export type AccessDecision = { ok: true } | { ok: false; status: number; code: string; message: string };

const retryMessage = "Повторить можно только свой документ со статусом «ошибка» или «в очереди».";
const missingMessage = "Документ не найден";
const demoMessage = "Демо-корпус только для чтения.";

export function documentMutationDecision(
  document: DocumentAccess | null,
  callerUserId: string,
  action: "retry" | "delete",
): AccessDecision {
  if (!document)
    return {
      ok: false,
      status: 404,
      code: "not_found",
      message: action === "retry" ? retryMessage : missingMessage,
    };
  if (document.isDemoCorpus) return { ok: false, status: 403, code: "demo_readonly", message: demoMessage };
  if (document.userId !== callerUserId) {
    return {
      ok: false,
      status: 404,
      code: "not_found",
      message: action === "retry" ? retryMessage : missingMessage,
    };
  }
  if (action === "retry" && document.status !== "failed" && document.status !== "queued") {
    return { ok: false, status: 404, code: "not_found", message: retryMessage };
  }
  return { ok: true };
}
