import { DEMO_SESSION_ID } from "@/server/db/constants";

export type DocumentAccess = {
  sessionId: string;
  status?: string;
};

export type AccessDecision =
  | { ok: true }
  | { ok: false; status: number; code: string; message: string };

const retryMessage = "Повторить можно только свой документ со статусом «ошибка».";
const missingMessage = "Документ не найден";
const demoMessage = "Демо-корпус только для чтения.";

export function documentMutationDecision(document: DocumentAccess | null, callerSessionId: string, action: "retry" | "delete"): AccessDecision {
  if (callerSessionId === DEMO_SESSION_ID) {
    return { ok: false, status: 403, code: "demo_readonly", message: demoMessage };
  }
  if (!document) return { ok: false, status: 404, code: "not_found", message: action === "retry" ? retryMessage : missingMessage };
  if (document.sessionId === DEMO_SESSION_ID) return { ok: false, status: 403, code: "demo_readonly", message: demoMessage };
  if (document.sessionId !== callerSessionId) {
    return { ok: false, status: 404, code: "not_found", message: action === "retry" ? retryMessage : missingMessage };
  }
  if (action === "retry" && document.status !== "failed") {
    return { ok: false, status: 404, code: "not_found", message: retryMessage };
  }
  return { ok: true };
}
