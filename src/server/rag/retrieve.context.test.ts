import { beforeAll, describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { retrieve, retrieveForChat } from "./retrieve";

function user(id: string, text: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

describe("contextual and overview retrieval", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "vitest-better-auth-secret-32chars";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("returns an overview of available documents for a catalog question", async () => {
    const found = await retrieveForChat([user("q1", "А что там есть?")], "demo");
    expect(found.sources.length).toBeGreaterThan(0);
    expect(found.sources.some((source) => source.documentTitle.includes("severnaya") || source.content.length > 0)).toBe(true);
  });

  it("reuses earlier sources when a follow-up finds nothing new", async () => {
    const first = await retrieve("телефон регистратуры", "demo", "hybrid");
    expect(first.sources.length).toBeGreaterThan(0);
    const followUp = await retrieveForChat(
      [
        user("q1", "Какой телефон у регистратуры?"),
        {
          id: "a1",
          role: "assistant",
          parts: [
            { type: "text", text: "Телефон указан в памятке. [1]" },
            { type: "data-citations", data: first.sources } as UIMessage["parts"][number],
          ],
        },
        user("q2", "Не понял"),
      ],
      "demo",
    );
    expect(followUp.sources.length).toBeGreaterThan(0);
  });

  it("does not reuse the previous turn for a question outside the documents", async () => {
    const direct = await retrieve("Какая погода в Токио?", "demo", "hybrid");
    const found = await retrieveForChat(
      [user("q1", "Какой телефон у регистратуры?"), user("q2", "Какая погода в Токио?")],
      "demo",
    );
    expect(found.sources.map((source) => source.chunkId)).toEqual(direct.sources.map((source) => source.chunkId));
    expect(found.sources.some((source) => source.content.toLowerCase().includes("телефон"))).toBe(false);
  });
});
