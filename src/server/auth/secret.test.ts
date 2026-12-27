import { afterEach, describe, expect, it } from "bun:test";
import { betterAuthSecret, resetAuthSecretCache } from "./secret";

const env = process.env as Record<string, string | undefined>;
const previous = {
  secret: env.BETTER_AUTH_SECRET,
  nodeEnv: env.NODE_ENV,
  phase: env.NEXT_PHASE,
};

afterEach(() => {
  if (previous.secret === undefined) delete env.BETTER_AUTH_SECRET;
  else env.BETTER_AUTH_SECRET = previous.secret;
  if (previous.nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = previous.nodeEnv;
  if (previous.phase === undefined) delete env.NEXT_PHASE;
  else env.NEXT_PHASE = previous.phase;
  resetAuthSecretCache();
});

describe("betterAuthSecret", () => {
  it("throws in production runtime when the secret is missing", async () => {
    env.NODE_ENV = "production";
    delete env.NEXT_PHASE;
    delete env.BETTER_AUTH_SECRET;
    resetAuthSecretCache();
    await expect(betterAuthSecret()).rejects.toThrow(/BETTER_AUTH_SECRET/);
  });

  it("allows an ephemeral secret outside production runtime", async () => {
    env.NODE_ENV = "test";
    delete env.BETTER_AUTH_SECRET;
    resetAuthSecretCache();
    const secret = await betterAuthSecret();
    expect(secret.length).toBeGreaterThanOrEqual(32);
  });
});
