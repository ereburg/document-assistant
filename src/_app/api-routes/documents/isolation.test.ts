import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { GET as getDocument } from "./get-document";
import { GET as listDocuments } from "./list-documents";
import { GET as listChats } from "../chats/list-chats";
import { GET as getChat } from "../chats/get-chat";
import { GET as getUsage } from "../usage/get-usage";
import { POST as demoLogin } from "../auth/demo-login";
import { GET as listAuthProviders } from "../auth/list-providers";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chats, documents, chunks, usageLogs } from "@/server/db/schema";
import { getAuth } from "@/server/auth/auth";
import { resetEnvCache } from "@/server/config/env";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signUp(email: string, name: string) {
  const auth = await getAuth();
  const { headers } = await auth.api.signUpEmail({
    returnHeaders: true,
    body: { email, password: "password1", name },
  });
  return cookieHeader(headers);
}

describe("user isolation and auth routes", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterAll(() => {
    resetEnvCache();
  });

  it("returns 401 for unauthenticated document, chat and usage reads", async () => {
    const documentsResponse = await listDocuments(new Request("http://local/api/documents"));
    const chatsResponse = await listChats(new Request("http://local/api/chats"));
    const usageResponse = await getUsage(new Request("http://local/api/usage"));
    expect(documentsResponse.status).toBe(401);
    expect(chatsResponse.status).toBe(401);
    expect(usageResponse.status).toBe(401);
  });

  it("hides another user's document and chat behind 404", async () => {
    const cookieA = await signUp("alice-isolation@example.com", "Alice");
    const cookieB = await signUp("bob-isolation@example.com", "Bob");
    const db = getDb();
    const documentId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const alice = await (await getAuth()).api.getSession({ headers: new Headers({ cookie: cookieA }) });
    expect(alice?.user.id).toBeTruthy();
    await db.insert(documents).values({
      id: documentId,
      userId: alice!.user.id,
      isDemoCorpus: false,
      title: "alice-secret.md",
      mime: "text/markdown",
      sizeBytes: 12,
      status: "ready",
    });
    await db.insert(chats).values({
      id: chatId,
      externalId: "alice-chat",
      userId: alice!.user.id,
      title: "Секретный чат",
    });

    const own = await getDocument(
      new Request(`http://local/api/documents/${documentId}`, { headers: { cookie: cookieA } }),
      {
        params: Promise.resolve({ id: documentId }),
      },
    );
    expect(own.status).toBe(200);

    const foreign = await getDocument(
      new Request(`http://local/api/documents/${documentId}`, { headers: { cookie: cookieB } }),
      {
        params: Promise.resolve({ id: documentId }),
      },
    );
    expect(foreign.status).toBe(404);

    const listed = await listDocuments(
      new Request("http://local/api/documents", { headers: { cookie: cookieB } }),
    );
    const body = (await listed.json()) as { documents: Array<{ id: string; title: string }> };
    expect(body.documents.some((row) => row.id === documentId || row.title === "alice-secret.md")).toBe(
      false,
    );

    const foreignChat = await getChat(
      new Request("http://local/api/chats/alice-chat", { headers: { cookie: cookieB } }),
      {
        params: Promise.resolve({ id: "alice-chat" }),
      },
    );
    expect(foreignChat.status).toBe(404);

    await db.delete(documents).where(eq(documents.id, documentId));
    await db.delete(chats).where(eq(chats.id, chatId));
  });

  it("signs into the demo account without exposing a password", async () => {
    const response = await demoLogin(new Request("http://local/api/auth/demo", { method: "POST" }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; user: { email: string; isDemo: boolean } };
    expect(body.ok).toBe(true);
    expect(body.user.isDemo).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/password/i);
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("lists enabled auth providers without secrets", async () => {
    const response = await listAuthProviders(new Request("http://local/api/auth/providers"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ emailPassword: true, demo: true });
    expect(JSON.stringify(body)).not.toMatch(/SECRET|CLIENT_SECRET/i);
  });

  it("paginates tied timestamps, finds literal Cyrillic titles and rejects invalid cursors", async () => {
    const cookie = await signUp("pages@example.com", "Pages");
    const other = await signUp("other-pages@example.com", "Other");
    const owner = await (await getAuth()).api.getSession({ headers: new Headers({ cookie }) });
    const db = getDb();
    const now = new Date();
    await db.insert(chats).values(
      Array.from({ length: 1000 }, (_, i) => ({
        userId: owner!.user.id,
        externalId: "row-" + i,
        title: i === 0 ? "ПрИвЕт 100%_" : "Заголовок " + i,
        updatedAt: i === 0 ? new Date(0) : now,
      })),
    );
    const page = async (params = "", session = cookie) =>
      listChats(new Request("http://local/api/chats" + params, { headers: { cookie: session } }));
    const first = await (await page()).json();
    expect(first.chats).toHaveLength(50);
    const next = "?cursor=" + encodeURIComponent(first.nextCursor);
    const ids = new Set<string>();
    let current = first;
    let bytes = 0;
    for (let i = 0; i < 20; i++) {
      bytes += Buffer.byteLength(JSON.stringify(current.chats));
      for (const row of current.chats) ids.add(row.externalId);
      if (!current.nextCursor) break;
      current = await (await page("?cursor=" + encodeURIComponent(current.nextCursor))).json();
    }
    expect(current.nextCursor).toBeNull();
    expect(ids.size).toBe(1000);
    expect(Buffer.byteLength(JSON.stringify(first)) * 18).toBeLessThan(bytes);
    expect((await (await page(next, other)).json()).chats).toHaveLength(0);
    expect((await page("?cursor=garbage")).status).toBe(400);
    expect((await (await page("?q=" + encodeURIComponent("привет 100%_"))).json()).chats[0].externalId).toBe(
      "row-0",
    );
    expect((await (await page("?q=%25")).json()).chats).toHaveLength(1);
  }, 15000);
  it("omits partial text until the document is ready", async () => {
    const cookie = await signUp("poll@example.com", "Poll");
    const userId = (await (await getAuth()).api.getSession({ headers: new Headers({ cookie }) }))!.user.id;
    const db = getDb(),
      id = crypto.randomUUID();
    await db.insert(documents).values({
      id,
      userId,
      title: "scan.pdf",
      mime: "application/pdf",
      sizeBytes: 5000000,
      status: "embedding",
      processedChunks: 500,
      totalChunks: 501,
    });
    const text = "а".repeat(800);
    await db.insert(chunks).values(
      Array.from({ length: 500 }, (_, idx) => ({
        documentId: id,
        userId,
        idx,
        content: text,
        tokenCount: 200,
      })),
    );
    const read = async () =>
      (
        await getDocument(new Request("http://local/api/documents/" + id, { headers: { cookie } }), {
          params: Promise.resolve({ id }),
        })
      ).json();
    const pending = await read();
    expect(pending.document.processedChunks).toBe(500);
    expect(pending.chunks).toHaveLength(0);
    await db.update(documents).set({ status: "ready" }).where(eq(documents.id, id));
    const ready = await read();
    expect(ready.chunks).toHaveLength(500);
    expect(ready.chunks[0].content).toBe(text);
    expect(Buffer.byteLength(JSON.stringify(pending))).toBeLessThan(1024);
    expect(Buffer.byteLength(JSON.stringify(ready))).toBeGreaterThan(800000);
  });
  it("keeps all-time, period, Moscow midnight, platform and owner totals distinct", async () => {
    const cookie = await signUp("cost@example.com", "Costs");
    const read = async (search = "") =>
      (await getUsage(new Request("http://local/api/usage" + search, { headers: { cookie } }))).json();
    const owner = (await (await getAuth()).api.getSession({ headers: new Headers({ cookie }) }))!.user.id;
    const db = getDb();
    expect((await read()).byProvider).toEqual([]);
    const midnight = sql`(date_trunc('day',now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow')`;
    for (const [index, age] of [0, 0, 1, 8, 31].entries()) {
      await db.insert(usageLogs).values({
        userId: owner,
        createdAt: sql`${midnight} - ${age} * interval '1 day'`,
        kind: "embed",
        model: "m",
        provider: index ? "byok:openai" : "openai-compatible",
        requestId: String(index),
        inputTokens: 9,
        outputTokens: 1,
        costRub: 1,
      });
    }
    const other = await signUp("isolated-costs@example.com", "Other costs");
    const separate = await (
      await getUsage(new Request("http://local/api/usage", { headers: { cookie: other } }))
    ).json();
    expect(separate.total).toBe(0);
    const all = await read();
    expect([all.total, all.today, all.platformToday, all.periodRequests]).toEqual([5, 2, 1, 3]);
    expect(all.todayBreakdown.byKind[0].tokens).toBe(20);
    expect(all.byKind[0].requests).toBe(5);
    for (const [days, count] of [
      [1, 2],
      [7, 3],
      [30, 4],
    ]) {
      const report = await read("?days=" + days);
      expect(report.byDay).toHaveLength(days);
      expect(report.byKind[0].requests).toBe(count);
      expect(report.total).toBe(5);
    }
  });
});
