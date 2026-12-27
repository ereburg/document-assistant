import { describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import { chatTooLarge, questionTooLong } from "./limits";

function message(text: string): UIMessage {
  return { id: "m", role: "user", parts: [{ type: "text", text }] };
}

describe("chat limits", () => {
  it("rejects a huge history and a huge question", () => {
    expect(chatTooLarge(Array.from({ length: 33 }, () => message("a")))).toMatch(/История/);
    expect(chatTooLarge([message("a".repeat(24_001))])).toMatch(/История/);
    expect(chatTooLarge([message("короткий вопрос")])).toBeNull();
    expect(questionTooLong("a".repeat(4_001))).toMatch(/длинный/);
    expect(questionTooLong("когда запись")).toBeNull();
  });
});
