import { afterEach, describe, expect, it } from "vitest";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { readSessionToken, signSessionToken } from "./session-token";

const env = process.env as Record<string, string | undefined>;
const secret = "local-test-session-secret-32chars-min";
const previous = { secret: env.SESSION_SECRET, nodeEnv: env.NODE_ENV };

afterEach(() => {
  if (previous.secret === undefined) delete env.SESSION_SECRET;
  else env.SESSION_SECRET = previous.secret;
  if (previous.nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = previous.nodeEnv;
});

describe("session tokens", () => {
  it("signs a random id and rejects tampering or the reserved demo id", async () => {
    env.SESSION_SECRET = secret;
    env.NODE_ENV = "test";
    const sessionId = crypto.randomUUID();
    const token = await signSessionToken(sessionId);
    expect(await readSessionToken(token)).toBe(sessionId);
    expect(await readSessionToken(`${token}x`)).toBeNull();
    expect(await readSessionToken(sessionId)).toBeNull();
    expect(await readSessionToken(DEMO_SESSION_ID)).toBeNull();
    expect(await readSessionToken(`${DEMO_SESSION_ID}.aaaa`)).toBeNull();
    await expect(signSessionToken(DEMO_SESSION_ID)).rejects.toThrow(/reserved/);
  });

  it("requires a long SESSION_SECRET in production", async () => {
    env.NODE_ENV = "production";
    delete env.SESSION_SECRET;
    await expect(signSessionToken(crypto.randomUUID())).rejects.toThrow(/SESSION_SECRET/);
    env.SESSION_SECRET = "too-short";
    await expect(signSessionToken(crypto.randomUUID())).rejects.toThrow(/32/);
  });
});
