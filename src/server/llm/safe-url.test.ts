import { describe, expect, it } from "bun:test";
import { allowProviderLoopback, assertFetchableUrl, pinnedLookup } from "./safe-url";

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
    expect(() => assertFetchableUrl("http://[::ffff:7f00:1]/v1", false)).toThrow(/недоступен/);
    expect(() => assertFetchableUrl("http://[::ffff:a9fe:a9fe]/latest", true)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://[::]/", true)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://[::ffff:a00:1]/", true)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://[::ffff:c0a8:1]/", false)).toThrow(/нельзя/);
    expect(() => assertFetchableUrl("http://[fc00::1]/", true)).toThrow(/нельзя/);
  });

  it("refuses loopback provider addresses on the hosted app", () => {
    const env = process.env as Record<string, string | undefined>;
    const previousApp = env.CURSOR_APP_ID;
    const previousNode = env.NODE_ENV;
    const previousFlag = env.ALLOW_PROVIDER_LOOPBACK;
    try {
      env.CURSOR_APP_ID = "hosted";
      delete env.ALLOW_PROVIDER_LOOPBACK;
      expect(allowProviderLoopback()).toBe(false);
      delete env.CURSOR_APP_ID;
      env.NODE_ENV = "production";
      expect(allowProviderLoopback()).toBe(false);
      expect(() => assertFetchableUrl("http://example.com/v1", false)).toThrow(/https/);
      env.CURSOR_APP_ID = "hosted";
      expect(() => assertFetchableUrl("http://127.0.0.1:11434/v1", allowProviderLoopback())).toThrow(
        /недоступен/,
      );
    } finally {
      if (previousApp === undefined) delete env.CURSOR_APP_ID;
      else env.CURSOR_APP_ID = previousApp;
      if (previousNode === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = previousNode;
      if (previousFlag === undefined) delete env.ALLOW_PROVIDER_LOOPBACK;
      else env.ALLOW_PROVIDER_LOOPBACK = previousFlag;
    }
  });

  it("dials only the addresses chosen before the connection", () => {
    const lookup = pinnedLookup(["203.0.113.10"]);
    lookup("internal.example", { all: true }, (_error, address) => {
      expect(address).toEqual([{ address: "203.0.113.10", family: 4 }]);
    });
    lookup("::ffff:7f00:1", (_error, address, family) => {
      expect(address).toBe("203.0.113.10");
      expect(family).toBe(4);
    });
  });
});
