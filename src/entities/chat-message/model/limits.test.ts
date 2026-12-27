import { describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import { chatTooLarge, questionTooLong, remainingQuestionChars } from "./limits";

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

it("counts the next question once at both inclusive history limits", () => {
  const history = Array.from({ length: 31 }, () => message("a"));
  expect(remainingQuestionChars(history)).toBeGreaterThan(0);
  history.push(message("b"));
  expect(chatTooLarge(history)).toBeNull();
  expect(remainingQuestionChars(history)).toBe(0);
  const text = [message("a".repeat(23999))];
  expect(remainingQuestionChars(text)).toBe(1);
  expect(chatTooLarge([...text, message("b")])).toBeNull();
  expect(chatTooLarge([...text, message("bb")])).toMatch(/История/);
  expect(questionTooLong("я".repeat(4000))).toBeNull();
});
