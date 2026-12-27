import { expect, it } from "bun:test";
import { documentList, turnSchema } from "@/entities/chat-message/model/contracts";
import type { ChatUIMessage } from "../rag/types";
import { applyTurn } from "./turn";
import { makeTurn } from "@/entities/chat-message/model/request";

const user: ChatUIMessage = { id: "q", role: "user", parts: [{ type: "text", text: "Вопрос" }] };
const previous: ChatUIMessage = { id: "a", role: "assistant", parts: [{ type: "text", text: "Ответ" }] };

it("sends a delta and restores the original transcript on the server", () => {
  const request = turnSchema.parse(makeTurn("chat", [previous, user], "auto"));
  expect(JSON.stringify(request)).not.toContain("Ответ");
  expect(applyTurn([previous], request)).toEqual([previous, user]);
  expect(() => applyTurn([], request)).toThrow();
  expect(() => applyTurn([previous, user], request)).toThrow();
});

it("accepts only a decision for a pending tool and preserves stored arguments", () => {
  const input = { name: "Test", contact: "123", summary: "Запись" };
  const pending: ChatUIMessage = {
    id: "action",
    role: "assistant",
    parts: [
      {
        type: "tool-create_lead",
        state: "approval-requested",
        approval: { id: "confirm" },
        toolCallId: "tool",
        input,
      },
    ],
  };
  const request = {
    id: "chat",
    previousId: pending.id,
    turn: { type: "approval" as const, id: "confirm", approved: true },
  };
  const approved = applyTurn([user, pending], request);
  expect(approved[1].parts[0]).toMatchObject({ state: "approval-responded", input });
  expect(makeTurn("chat", approved, "auto").turn).toEqual(request.turn);
  expect(() => applyTurn(approved, request)).toThrow();
});

it("rejects invalid statuses, empty questions and oversized requests", () => {
  expect(documentList.safeParse({ documents: [{ status: "secret" }] }).success).toBe(false);
  for (const text of [" ", "x".repeat(8001)]) {
    expect(
      turnSchema.safeParse({ id: "c", previousId: null, turn: { id: "q", type: "question", text } }).success,
    ).toBe(false);
  }
});

it("keeps a validated file selection with the user's question", () => {
  const request = makeTurn("chat", [user], "auto");
  const documentIds = [crypto.randomUUID()];
  const withIds = (ids: string[]) => ({ ...request, turn: { ...request.turn, documentIds: ids } });
  expect(applyTurn([], turnSchema.parse(withIds(documentIds)))[0].metadata?.documentIds).toEqual(documentIds);
  expect(turnSchema.safeParse(withIds(["invalid"])).success).toBe(false);
  expect(turnSchema.safeParse(withIds([])).success).toBe(false);
});
