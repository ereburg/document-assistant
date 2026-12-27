import type { TurnRequest } from "@/entities/chat-message/model/contracts";
import type { ChatUIMessage } from "../rag/types";
import { ChatConflict } from "../rag/persist";

// Clients supply only the new question or a decision. Tool inputs and previous
// messages always come from the session's stored conversation.
export function applyTurn(history: ChatUIMessage[], { previousId, turn }: TurnRequest): ChatUIMessage[] {
  const last = history.at(-1);
  if ((last?.id ?? null) !== previousId) throw new ChatConflict();
  if (turn.type === "question") {
    if (history.some((m) => m.id === turn.id)) throw new ChatConflict();
    return [
      ...history,
      {
        id: turn.id,
        role: "user",
        ...(turn.documentIds ? { metadata: { documentIds: turn.documentIds } } : {}),
        parts: [{ type: "text", text: turn.text }],
      },
    ];
  }
  if (!last || last.role !== "assistant") throw new ChatConflict();
  let matched = false;
  const parts = last.parts.map((part): ChatUIMessage["parts"][number] => {
    if (
      part.type !== "tool-create_lead" ||
      part.state !== "approval-requested" ||
      part.approval.id !== turn.id
    )
      return part;
    matched = true;
    return { ...part, state: "approval-responded", approval: { ...part.approval, approved: turn.approved } };
  });
  if (!matched) throw new ChatConflict();
  return [...history.slice(0, -1), { ...last, parts }];
}
