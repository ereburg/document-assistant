import { describe, expect, it } from "bun:test";
import { costRub } from "./pricing";

describe("costRub", () => {
  it("prices input and output from the provider table", () => {
    expect(costRub({ kind: "chat", provider: "yandex", inputTokens: 2000, outputTokens: 1000 })).toBe(2);
  });

  it("treats a local embedding as free", () => {
    expect(costRub({ kind: "embed", provider: "local", inputTokens: 5000, outputTokens: 0 })).toBe(0);
  });

  it("rounds to four decimal places", () => {
    expect(costRub({ kind: "chat", provider: "openai-compatible", inputTokens: 100, outputTokens: 0 })).toBe(
      0.015,
    );
  });
});
