import { describe, expect, it } from "vitest";
import { probeProvider } from "./probe";

describe("probeProvider", () => {
  it("rejects a loopback openai address without echoing the key", async () => {
    const result = await probeProvider("openai-compatible", {
      openaiCompatible: { baseURL: "http://127.0.0.1:9/v1", apiKey: "super-secret-key", model: "m" },
    });
    expect(result.ok).toBe(false);
    expect(result.message).not.toContain("super-secret-key");
    expect(JSON.stringify(result)).not.toContain("super-secret-key");
  });
});
