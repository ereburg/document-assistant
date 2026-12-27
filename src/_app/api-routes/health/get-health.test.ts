import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { GET } from "./get-health";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";

const env = process.env as Record<string, string | undefined>;

describe("health engine", () => {
  beforeAll(async () => {
    delete env.DATABASE_URL;
    env.DA_PGLITE_DIR = "memory://";
    env.EMBEDDING_PROVIDER = "local";
    env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterAll(() => {
    env.NODE_ENV = "test";
    delete env.DATABASE_URL;
    resetEnvCache();
  });

  it("reports the active engine", async () => {
    const response = await GET(new Request("http://local/api/health"));
    const body = (await response.json()) as { ok: boolean; engine: string };
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.engine).toBe("pglite");
  });

  it("returns 503 when production has DATABASE_URL but the engine is not postgres", async () => {
    env.NODE_ENV = "production";
    env.DATABASE_URL = "postgres://reviewer@127.0.0.1:1/document_assistant";
    const response = await GET(new Request("http://local/api/health"));
    const body = (await response.json()) as { ok: boolean; engine: string };
    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.engine).toBe("pglite");
  });
});
