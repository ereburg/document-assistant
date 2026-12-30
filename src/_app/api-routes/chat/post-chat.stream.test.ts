import { sql, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { chats, messageCitations, messages } from "@/server/db/schema";
import { beforeAll, describe, expect, it, vi } from "bun:test";

vi.mock("@/server/rag/retrieve", async () => {
  const actual = await vi.importActual<typeof import("@/server/rag/retrieve")>("@/server/rag/retrieve");
  return {
    ...actual,
    retrieveForChat: async (...args: Parameters<typeof actual.retrieveForChat>) => {
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      return actual.retrieveForChat(...args);
    },
  };
});

import { POST as postChat } from "./post-chat";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

describe("chat stream start", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("returns the SSE response before document retrieval finishes", async () => {
    const login = await demoLogin(
      new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.55" } }),
    );
    const cookie = cookieHeader(login.headers);
    const started = Date.now();
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          id: "stream-start",
          messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "телефон регистратуры" }] }],
          profileId: "demo",
        }),
      }),
    );
    expect(Date.now() - started).toBeLessThan(800);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type") ?? "").toMatch(/text\/event-stream|application\/json/);
    await response.text();
  });

  async function visitorCookie() {
    const login = await demoLogin(
      new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.56" } }),
    );
    return cookieHeader(login.headers);
  }
  async function ask(id: string, cookie?: string, messageId = "initial") {
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie: cookie ?? (await visitorCookie()), "content-type": "application/json" },
        body: JSON.stringify({
          id,
          profileId: "demo",
          messages: [
            {
              id: messageId,
              role: "user",
              parts: [{ type: "text", text: "До которого часа открыта запись?" }],
            },
          ],
        }),
      }),
    );
    expect(response.status).toBe(200);
    return response.text();
  }
  it("keeps the answer and citation when the ledger refuses both writes", async () => {
    const db = getDb();
    await db.execute(
      sql`alter table usage_logs add constraint test_cost_failure check(kind <> 'chat') not valid`,
    );
    try {
      const text = await ask("ledger-error");
      expect(text).not.toContain("Не удалось сохранить");
      const sources = await db
        .select({ id: messageCitations.messageId })
        .from(chats)
        .innerJoin(messages, eq(messages.chatId, chats.id))
        .innerJoin(messageCitations, eq(messageCitations.messageId, messages.id))
        .where(eq(chats.externalId, "ledger-error"));
      expect(sources.length).toBeGreaterThan(0);
    } finally {
      await db.execute(sql`alter table usage_logs drop constraint test_cost_failure`);
    }
  }, 15000);
  it("reports a refused chat commit before the end of the stream", async () => {
    const db = getDb();
    await db.execute(
      sql`alter table chats add constraint test_save_failure check(external_id <> 'save-error')`,
    );
    try {
      const text = await ask("save-error");
      expect(text).toContain("chat_save_failed");
      expect(text).toContain("Не удалось сохранить диалог");
      expect(text.indexOf("Не удалось сохранить")).toBeLessThan(text.indexOf("[DONE]"));
      expect(text).not.toContain("test_save_failure");
    } finally {
      await db.execute(sql`alter table chats drop constraint test_save_failure`);
    }
  }, 15000);

  it("rejects a missing document instead of falling back to previous citations", async () => {
    const cookie = await visitorCookie();
    const id = "changed-selection";
    expect(await ask(id, cookie)).toContain("20:00");
    const [reply] = await getDb()
      .select({ clientId: messages.clientId, id: messages.id })
      .from(chats)
      .innerJoin(messages, eq(messages.chatId, chats.id))
      .where(eq(chats.externalId, id))
      .orderBy(sql`${messages.position} desc`)
      .limit(1);
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          id,
          provider: "demo",
          previousId: reply.clientId ?? reply.id,
          turn: { type: "question", id: "follow", text: "Поясни", documentIds: [crypto.randomUUID()] },
        }),
      }),
    );
    expect(response.status).toBe(400);
    const stream = await response.text();
    expect(stream).toContain("selection_unavailable");
    expect(stream).not.toContain("20:00");
    expect(stream).not.toContain("chat_save_failed");
  }, 15000);

  it("opens legacy history with its citations but refuses to reuse it for a new answer", async () => {
    const cookie = await visitorCookie();
    const id = "archived-example";
    expect(await ask(id, cookie)).toContain("20:00");
    const [chat] = await getDb()
      .update(chats)
      .set({ space: "legacy" })
      .where(eq(chats.externalId, id))
      .returning();
    const { loadChat } = await import("@/server/rag/persist");
    const archived = await loadChat(chat.userId, id);
    expect(archived?.messages.at(-1)?.parts.some((part) => part.type === "data-citations")).toBe(true);
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          id,
          provider: "demo",
          previousId: archived?.messages.at(-1)?.id,
          turn: { type: "question", id: "next", text: "Продолжи", space: "personal" },
        }),
      }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("space_changed");
    const { PATCH, DELETE } = await import("../chats/get-chat");
    const context = { params: Promise.resolve({ id }) };
    const url = "http://local/api/chats/" + id;
    const rename = await PATCH(
      new Request(url, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ title: "Переименованный" }),
      }),
      context,
    );
    expect(rename.status).toBe(404);
    expect((await loadChat(chat.userId, id))?.chat.title).toBe(chat.title);
    const remove = await DELETE(new Request(url, { method: "DELETE", headers: { cookie } }), context);
    expect(remove.status).toBe(200);
    expect(await loadChat(chat.userId, id)).toBeNull();
  }, 15000);

  it("reports a competing tab without overwriting the first committed turn", async () => {
    const cookie = await visitorCookie();
    const id = "two-tabs";
    const streams = await Promise.all([ask(id, cookie, "tab-a"), ask(id, cookie, "tab-b")]);
    expect(streams.filter((text) => text.includes("Не удалось сохранить диалог"))).toHaveLength(1);
    const rows = await getDb()
      .select({ role: messages.role })
      .from(chats)
      .innerJoin(messages, eq(messages.chatId, chats.id))
      .where(eq(chats.externalId, id))
      .orderBy(messages.position);
    expect(rows.map((row) => row.role)).toEqual(["user", "assistant"]);
  }, 15000);
});
