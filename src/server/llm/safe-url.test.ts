import { describe, expect, it } from "vitest";
import { assertFetchableUrl } from "./safe-url";

describe("assertFetchableUrl", () => {
  it("allows a public https address", () => {
    expect(assertFetchableUrl("https://openrouter.ai/api/v1", false).hostname).toBe("openrouter.ai");
  });

  it("allows loopback only when asked", () => {
    expect(assertFetchableUrl("http://localhost:11434/v1", true).hostname).toBe("localhost");
    expect(() => assertFetchableUrl("http://127.0.0.1:11434/v1", false)).toThrow(/недоступен/);
  });

  it("blocks metadata and private network addresses", () => {
    expect(() => assertFetchableUrl("http://169.254.169.254/latest", true)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://10.0.0.5/v1", true)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://192.168.0.1/v1", false)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://172.16.0.5/v1", true)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://127.0.0.2/v1", false)).toThrow(/недоступен/);
    expect(assertFetchableUrl("http://127.0.0.2/v1", true).hostname).toBe("127.0.0.2");
  });
});
