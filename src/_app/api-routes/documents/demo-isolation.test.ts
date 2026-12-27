import { GET as original } from "./original";
import { GET as ocr } from "./ocr";
import { tryIndex } from "@/server/ingest/worker";
import { MAX_SESSION_DOCUMENTS } from "@/server/documents/limits";
import {
  DocumentLimitError,
  StorageLimitError,
  enqueueDocument,
  claimDocument,
  deleteDocument as removeQueued,
} from "@/server/ingest/queue";
import { processDocument } from "@/server/ingest/process";
import { sql } from "drizzle-orm";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { DELETE as deleteDocument } from "./delete-document";
import { GET as getDocument } from "./get-document";
import { GET as listDocuments } from "./list-documents";
import { POST as retryDocument } from "./retry-document";
import { GET as getChat } from "../chats/get-chat";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { DEMO_USER_ID } from "@/server/db/constants";
import { chats, documents, user, ocrPages } from "@/server/db/schema";
import { getAuth } from "@/server/auth/auth";
import { cleanupExpiredDemoUsers } from "@/server/auth/demo-user";
import { resetEnvCache } from "@/server/config/env";
import { readUpload, saveUpload } from "@/server/ingest/storage";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function loginDemo(ip: string) {
  const response = await demoLogin(
    new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": ip } }),
  );
  expect(response.status).toBe(200);
  const cookie = cookieHeader(response.headers);
  const session = await (await getAuth()).api.getSession({ headers: new Headers({ cookie }) });
  expect(session?.user.id).toBeTruthy();
  expect(session?.user.isDemo).toBe(true);
  return { cookie, userId: session!.user.id };
}

describe("temporary demo accounts", () => {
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

  it("reserves bytes across owners and releases them only after deleting the original", async () => {
    const accounts = await Promise.all([loginDemo("203.0.113.71"), loginDemo("203.0.113.72")]);
    const old = process.env.STORAGE_BUDGET_BYTES;
    const rows = accounts.map(({ userId }) => ({
      userId,
      id: crypto.randomUUID(),
      title: "test.md",
      mime: "text/markdown",
    }));
    process.env.STORAGE_BUDGET_BYTES = "8";
    resetEnvCache();
    try {
      const results = await Promise.allSettled(rows.map((row) => enqueueDocument(row, new Uint8Array(8))));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.findIndex((r) => r.status === "rejected");
      expect(results[rejected]).toMatchObject({ reason: expect.any(StorageLimitError) });
      const loser = rows[rejected],
        winner = rows[1 - rejected];
      await expect(readUpload(loser.id)).rejects.toThrow();
      await removeQueued(winner.id, winner.userId);
      await enqueueDocument(loser, new Uint8Array(8));
      expect((await readUpload(loser.id)).length).toBe(8);
    } finally {
      if (old === undefined) delete process.env.STORAGE_BUDGET_BYTES;
      else process.env.STORAGE_BUDGET_BYTES = old;
      resetEnvCache();
      for (const row of rows) await removeQueued(row.id, row.userId);
    }
  });

  it("isolates PDF and OCR by owner, recovers expired work and invalidates claims on deletion", async () => {
    const a = await loginDemo("203.0.113.91"),
      b = await loginDemo("203.0.113.92"),
      id = crypto.randomUUID();
    const db = getDb();
    await db.insert(documents).values({
      id,
      userId: a.userId,
      title: "private.pdf",
      mime: "application/pdf",
      sizeBytes: 4,
      status: "ready",
    });
    await saveUpload(id, new TextEncoder().encode("%PDF"));
    await db
      .insert(ocrPages)
      .values({ documentId: id, page: 1, layer: { width: 10, height: 10, words: [] } });
    for (const route of [original, ocr])
      for (const who of [a, b]) {
        const res = await route(new Request("http://local/?page=1", { headers: { cookie: who.cookie } }), {
          params: Promise.resolve({ id }),
        });
        expect(res.status).toBe(who === a ? 200 : 404);
        expect(res.headers.get("cache-control")).toContain("no-store");
      }
    expect(await removeQueued(id, b.userId)).toBe(false);
    expect(await removeQueued(id, a.userId)).toBe(true);
    await expect(readUpload(id)).rejects.toThrow();
    const queued = crypto.randomUUID();
    await enqueueDocument(
      { id: queued, userId: a.userId, title: "note.md", mime: "text/markdown" },
      new TextEncoder().encode("Восстановление очереди после перезапуска"),
    );
    const first = await claimDocument(queued);
    expect(first?.attempts).toBe(1);
    expect(await claimDocument(queued)).toBeUndefined();
    await db.execute(sql`update documents set available_at=now() where id=${queued}`);
    await processDocument(queued);
    expect(
      (await db.execute(sql`select status,attempts,processed_chunks from documents where id=${queued}`))
        .rows[0],
    ).toMatchObject({ status: "ready", attempts: 2, processed_chunks: 1 });
    expect(await removeQueued(queued, a.userId)).toBe(true);
    expect((await db.execute(sql`select * from chunks where document_id=${queued}`)).rows).toHaveLength(0);
  });
  it("gives each demo login its own user and hides the other visitor's files and chats", async () => {
    const first = await loginDemo("203.0.113.41");
    const second = await loginDemo("203.0.113.42");
    expect(first.userId).not.toBe(second.userId);
    expect(first.userId).not.toBe(DEMO_USER_ID);
    expect(second.userId).not.toBe(DEMO_USER_ID);

    const documentId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const db = getDb();
    await db.insert(documents).values({
      id: documentId,
      userId: first.userId,
      isDemoCorpus: false,
      title: "first-demo-secret.md",
      mime: "text/markdown",
      sizeBytes: 12,
      status: "ready",
    });
    await db.insert(chats).values({
      id: chatId,
      externalId: "first-demo-chat",
      userId: first.userId,
      title: "Чат первого демо",
    });

    const foreignDocument = await getDocument(
      new Request(`http://local/api/documents/${documentId}`, { headers: { cookie: second.cookie } }),
      {
        params: Promise.resolve({ id: documentId }),
      },
    );
    expect(foreignDocument.status).toBe(404);

    const listed = await listDocuments(
      new Request("http://local/api/documents", { headers: { cookie: second.cookie } }),
    );
    const body = (await listed.json()) as { documents: Array<{ id: string; title: string }> };
    expect(body.documents.some((row) => row.id === documentId || row.title === "first-demo-secret.md")).toBe(
      false,
    );

    const foreignChat = await getChat(
      new Request("http://local/api/chats/first-demo-chat", { headers: { cookie: second.cookie } }),
      {
        params: Promise.resolve({ id: "first-demo-chat" }),
      },
    );
    expect(foreignChat.status).toBe(404);

    await db.delete(documents).where(eq(documents.id, documentId));
    await db.delete(chats).where(eq(chats.id, chatId));
  });

  it("shows clinic documents to both demo users and refuses delete", async () => {
    const first = await loginDemo("203.0.113.43");
    const second = await loginDemo("203.0.113.44");
    const listed = await listDocuments(
      new Request("http://local/api/documents", { headers: { cookie: first.cookie } }),
    );
    const body = (await listed.json()) as { documents: Array<{ id: string; demo: boolean; title: string }> };
    const clinic = body.documents.find((row) => row.demo);
    expect(clinic?.id).toBeTruthy();

    const visible = await getDocument(
      new Request(`http://local/api/documents/${clinic!.id}`, { headers: { cookie: second.cookie } }),
      {
        params: Promise.resolve({ id: clinic!.id }),
      },
    );
    expect(visible.status).toBe(200);

    const removed = await deleteDocument(
      new Request(`http://local/api/documents/${clinic!.id}`, {
        method: "DELETE",
        headers: { cookie: first.cookie },
      }),
      {
        params: Promise.resolve({ id: clinic!.id }),
      },
    );
    expect(removed.status).toBe(403);

    const retried = await retryDocument(
      new Request(`http://local/api/documents/${clinic!.id}/retry`, {
        method: "POST",
        headers: { cookie: first.cookie },
      }),
      {
        params: Promise.resolve({ id: clinic!.id }),
      },
    );
    expect(retried.status).toBe(403);

    const stillThere = await getDocument(
      new Request(`http://local/api/documents/${clinic!.id}`, { headers: { cookie: second.cookie } }),
      {
        params: Promise.resolve({ id: clinic!.id }),
      },
    );
    expect(stillThere.status).toBe(200);
  });

  it("removes expired demo accounts together with their uploads and chats", async () => {
    const expiredId = `demo-${crypto.randomUUID()}`;
    const documentId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const db = getDb();
    await db.insert(user).values({
      id: expiredId,
      name: "Демо-аккаунт",
      email: `${expiredId}@demo.document-assistant.local`,
      emailVerified: true,
      role: "user",
      isDemo: true,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    await saveUpload(documentId, new TextEncoder().encode("expired demo file"));
    await db.insert(documents).values({
      id: documentId,
      userId: expiredId,
      isDemoCorpus: false,
      title: "expired.md",
      mime: "text/markdown",
      sizeBytes: 16,
      status: "ready",
    });
    await db.insert(chats).values({
      id: chatId,
      externalId: "expired-demo-chat",
      userId: expiredId,
      title: "Протухший чат",
    });

    const removed = await cleanupExpiredDemoUsers();
    expect(removed).toBeGreaterThan(0);

    const [gone] = await db.select({ id: user.id }).from(user).where(eq(user.id, expiredId));
    expect(gone).toBeUndefined();
    const [document] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.id, documentId));
    expect(document).toBeUndefined();
    const [chat] = await db.select({ id: chats.id }).from(chats).where(eq(chats.id, chatId));
    expect(chat).toBeUndefined();
    await expect(readUpload(documentId)).rejects.toThrow();

    const [corpusOwner] = await db.select({ id: user.id }).from(user).where(eq(user.id, DEMO_USER_ID));
    expect(corpusOwner?.id).toBe(DEMO_USER_ID);
  });

  it("reserves the final upload slot once across a burst and leaves busy work queued", async () => {
    const { userId } = await loginDemo("192.0.2.87");
    const db = getDb();
    const row = { userId, title: "load.md", mime: "text/markdown" };
    await db.insert(documents).values(
      Array.from({ length: MAX_SESSION_DOCUMENTS - 1 }, () => ({
        ...row,
        id: crypto.randomUUID(),
        sizeBytes: 12,
        status: "ready" as const,
      })),
    );
    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, async () => {
        const id = crypto.randomUUID();
        await enqueueDocument({ ...row, id }, new TextEncoder().encode("Проверка очереди"));
        return id;
      }),
    );
    const accepted = attempts.filter((r) => r.status === "fulfilled");
    expect(accepted).toHaveLength(1);
    for (const r of attempts)
      if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DocumentLimitError);
    const id = accepted[0].value;
    try {
      const busy = tryIndex(crypto.randomUUID());
      expect(await tryIndex(id)).toBe(false);
      await busy;
      expect(await tryIndex(id)).toBe(true);
      expect((await db.select().from(documents).where(eq(documents.id, id)))[0].status).toBe("ready");
    } finally {
      await removeQueued(id, userId);
      await db.delete(user).where(eq(user.id, userId));
    }
  });
});
