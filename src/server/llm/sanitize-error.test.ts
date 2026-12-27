import { describe, expect, it } from "bun:test";
import { containsUpstreamLeak, sanitizeUpstreamError, sanitizeUserText } from "./sanitize-error";

describe("sanitizeUpstreamError", () => {
  it("maps upstream failures to closed codes and hides vendor details", () => {
    const error = Object.assign(
      new Error(
        "OpenRouter 429 from https://openrouter.ai/api/v1 model google/gemma-4-31b-it:free key sk-or-secret",
      ),
      {
        status: 429,
      },
    );
    const sanitized = sanitizeUpstreamError(error);
    expect(sanitized).toEqual({
      code: "rate_limited",
      status: 429,
      message: "Слишком много запросов к модели. Попробуйте позже.",
    });
    expect(containsUpstreamLeak(JSON.stringify(sanitized))).toBe(false);
    expect(JSON.stringify(sanitized)).not.toMatch(/openrouter|gemma|sk-or-|https:\/\//i);
  });

  it("strips urls, provider names and tokens from free text", () => {
    const cleaned = sanitizeUserText("Bearer abc https://openrouter.ai failed nvidia key sk-or-123");
    expect(cleaned).not.toMatch(/https:\/\/|openrouter|nvidia|sk-or-|bearer/i);
  });
});
