import type { ChatUIMessage } from "../rag/types";
import type { TurnRequest } from "../contracts";

export function makeTurn(id: string, messages: ChatUIMessage[], provider: string): TurnRequest {
  const last = messages.at(-1);
  if (last?.role === "user") {
    const text = last.parts
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join("\n");
    return {
      id,
      provider,
      previousId: messages.at(-2)?.id ?? null,
      turn: { type: "question", text, id: last.id },
    };
  }
  for (const part of last?.parts ?? []) {
    if (part.type === "tool-create_lead" && part.state === "approval-responded") {
      const { id: approvalId, approved } = part.approval;
      return { id, provider, previousId: last!.id, turn: { type: "approval", id: approvalId, approved } };
    }
  }
  throw new Error("Не удалось определить действие");
}
