import { describe, expect, it } from "bun:test";
import { getEnv, resetEnvCache } from "./env";

describe("lead webhook", () => {
  it("stays unset instead of calling the app back", () => {
    const previous = {
      webhook: process.env.LEAD_WEBHOOK_URL,
      database: process.env.DATABASE_URL,
    };
    delete process.env.LEAD_WEBHOOK_URL;
    process.env.DATABASE_URL = previous.database || "postgres://reviewer@localhost/document_assistant";
    resetEnvCache();
    expect(getEnv().LEAD_WEBHOOK_URL).toBeUndefined();
    if (previous.webhook === undefined) delete process.env.LEAD_WEBHOOK_URL;
    else process.env.LEAD_WEBHOOK_URL = previous.webhook;
    if (previous.database === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.database;
    resetEnvCache();
  });
});
