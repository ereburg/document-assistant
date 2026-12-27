import { afterEach, describe, expect, it } from "bun:test";
import { resetEnvCache } from "@/server/config/env";
import { databaseEngine, ensureDatabase, resetDatabaseBootstrapForTests } from "./bootstrap";

const env = process.env as Record<string, string | undefined>;

describe("production postgres bootstrap", () => {
  afterEach(() => {
    resetDatabaseBootstrapForTests();
    delete env.DATABASE_URL;
    env.NODE_ENV = "test";
    resetEnvCache();
  });

  it("does not fall back to in-memory pglite when production postgres is unreachable", async () => {
    env.NODE_ENV = "production";
    env.DATABASE_URL = "postgres://reviewer@127.0.0.1:1/document_assistant";
    env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    resetEnvCache();
    resetDatabaseBootstrapForTests();

    await expect(ensureDatabase()).rejects.toThrow();
    expect(databaseEngine()).toBeUndefined();

    await expect(ensureDatabase()).rejects.toThrow();
    expect(databaseEngine()).not.toBe("pglite");
  }, 30_000);
});
