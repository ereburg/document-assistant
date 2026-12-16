import { describe, expect, it } from "vitest";
import { allowProviderLoopback, assertFetchableUrl } from "./safe-url";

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

  it("refuses loopback provider addresses on the hosted app", () => {
    const previous = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "hosted";
    delete process.env.ALLOW_PROVIDER_LOOPBACK;
    expect(allowProviderLoopback()).toBe(false);
    expect(() => assertFetchableUrl("http://127.0.0.1:11434/v1", allowProviderLoopback())).toThrow(/недоступен/);
    if (previous === undefined) delete process.env.CURSOR_APP_ID;
    else process.env.CURSOR_APP_ID = previous;
  });
});
