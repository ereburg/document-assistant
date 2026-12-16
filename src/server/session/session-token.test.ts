import { afterEach, describe, expect, it } from "vitest";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { readSessionToken, resetSessionSecretCache, signSessionToken } from "./session-token";

const env = process.env as Record<string, string | undefined>;
const secret = "local-test-session-secret-32chars-min";
const previous = { secret: env.SESSION_SECRET, nodeEnv: env.NODE_ENV, databaseUrl: env.DATABASE_URL };

afterEach(() => {
  if (previous.secret === undefined) delete env.SESSION_SECRET;
  else env.SESSION_SECRET = previous.secret;
  if (previous.nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = previous.nodeEnv;
  if (previous.databaseUrl === undefined) delete env.DATABASE_URL;
  else env.DATABASE_URL = previous.databaseUrl;
  resetSessionSecretCache();
});

describe("session tokens", () => {
  it("signs a random id and rejects tampering or the reserved demo id", async () => {
    env.SESSION_SECRET = secret;
    env.NODE_ENV = "test";
    resetSessionSecretCache();
    const sessionId = crypto.randomUUID();
    const token = await signSessionToken(sessionId);
    expect(await readSessionToken(token)).toBe(sessionId);
    expect(await readSessionToken(`${token}x`)).toBeNull();
    expect(await readSessionToken(sessionId)).toBeNull();
    expect(await readSessionToken(DEMO_SESSION_ID)).toBeNull();
    expect(await readSessionToken(`${DEMO_SESSION_ID}.aaaa`)).toBeNull();
    await expect(signSessionToken(DEMO_SESSION_ID)).rejects.toThrow(/reserved/);
  });

  it("boots in production without SESSION_SECRET by deriving one from the database url", async () => {
    env.NODE_ENV = "production";
    delete env.SESSION_SECRET;
    env.DATABASE_URL = "postgres://platform:secret-value@db.internal:5432/assistant";
    resetSessionSecretCache();
    const sessionId = crypto.randomUUID();
    const token = await signSessionToken(sessionId);
    resetSessionSecretCache();
    expect(await readSessionToken(token)).toBe(sessionId);
  });
});
