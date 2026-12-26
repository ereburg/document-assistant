import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "bun:test";
import { eq } from "drizzle-orm";
import { compareSearch } from "./rag/retrieve";
import { getEnv, resetEnvCache } from "./env";
import { getDb, getPool } from "./db/client";
import { ChatConflict, listChats, loadChat, persistChat } from "./rag/persist";
import { chats, documents, chunks, ocrPages, usageLogs, messageCitations } from "./db/schema";
import { claimDocument, deleteDocument, enqueueDocument, retryDocument } from "./ingest/queue";
import { readUpload, removeUpload } from "./ingest/storage";
import { processDocument } from "./ingest/process";
import * as usage from "./llm/usage";
import * as embed from "./ingest/embed";
import { deliverLead } from "./leads";
import { POST as receive } from "@/app/api/mock-crm/route";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Postgres reliability", () => {
  let directory: string;
  beforeAll(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    if (!url.pathname.endsWith("_test")) throw new Error("Use a disposable *_test database");
    directory = await mkdtemp(join(tmpdir(), "da-test-"));
    resetEnvCache();
    vi.stubEnv("UPLOAD_DIR", directory);
    vi.stubEnv("DATABASE_URL", url.href);
    vi.stubEnv("EMBEDDING_PROVIDER", "local");
    vi.stubEnv("LEAD_WEBHOOK_URL", "http://localhost/api/mock-crm");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    if (!directory) return;
    await getPool().end();
    await rm(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  async function upload() {
    const row = {
      id: crypto.randomUUID(),
      sessionId: crypto.randomUUID(),
      title: "test.md",
      mime: "text/markdown",
    };
    await enqueueDocument(row, Buffer.from("Время работы с девяти утра."));
    return row;
  }
  async function state(id: string) {
    return (await getDb().select().from(documents).where(eq(documents.id, id)))[0];
  }
  async function expire(id: string) {
    await getDb()
      .update(documents)
      .set({ availableAt: new Date(0) })
      .where(eq(documents.id, id));
  }

  it("indexes a scanned page for full-text search and removes its coordinates on deletion", async () => {
    const id = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const pdf = await readFile("docs/screens/ocr-example.pdf");
    await enqueueDocument({ id, sessionId, title: "scan.pdf", mime: "application/pdf" }, pdf);
    await processDocument(id);
    expect(await state(id)).toMatchObject({ status: "ready", pageCount: 2 });
    const layers = () => getDb().select().from(ocrPages).where(eq(ocrPages.documentId, id));
    expect((await layers()).map((row) => row.page)).toEqual([2]);
    const result = await compareSearch("Запись открыта", sessionId);
    expect(result.fts).toMatchObject([{ documentId: id, page: 2 }]);
    expect(await deleteDocument(id, sessionId)).toBe(true);
    expect(await layers()).toEqual([]);
  }, 30000);

  it("compares all three rankings with one query embedding and the same session scope", async () => {
    const mine = await upload();
    const other = await upload();
    await processDocument(mine.id);
    await processDocument(other.id);
    const provider = embed.getEmbeddingProvider();
    const query = vi.spyOn(provider, "embedQuery");
    vi.spyOn(embed, "getEmbeddingProvider").mockReturnValue(provider);
    const result = await compareSearch("Время работы с девяти утра.", mine.sessionId);
    expect(query).toHaveBeenCalledTimes(1);
    for (const mode of ["vector", "fts", "hybrid"] as const) {
      expect(result[mode].map((row) => row.documentId)).toEqual([mine.id]);
      expect(result.ms[mode]).toBeGreaterThanOrEqual(0);
    }
  });

  it("restricts both retrieval legs to selected owned documents without falling back", async () => {
    const mine = await upload();
    const another = { ...mine, id: crypto.randomUUID(), title: "another.md" };
    const other = await upload();
    const query = "Время работы с девяти утра.";
    await enqueueDocument(another, Buffer.from(query));
    for (const file of [mine, another, other]) await processDocument(file.id);
    const scoped = await compareSearch(query, mine.sessionId, true, [another.id, other.id]);
    const forbidden = await compareSearch(query, mine.sessionId, true, [other.id]);
    for (const mode of ["vector", "fts", "hybrid"] as const) {
      expect(scoped[mode].map((row) => row.documentId)).toEqual([another.id]);
      expect(forbidden[mode]).toEqual([]);
    }
  });

  it("requeues a failed upload once for its owner and reuses the saved file", async () => {
    const { id, sessionId } = await upload();
    await getDb()
      .update(documents)
      .set({ status: "failed", error: "offline", attempts: 3 })
      .where(eq(documents.id, id));
    expect(await retryDocument(id, crypto.randomUUID())).toBe(false);
    const queued = await Promise.all([retryDocument(id, sessionId), retryDocument(id, sessionId)]);
    expect(queued.filter(Boolean)).toHaveLength(1);
    expect(await state(id)).toMatchObject({ status: "queued", attempts: 0, error: null });
    await processDocument(id);
    expect(await state(id)).toMatchObject({ status: "ready", attempts: 1, processedChunks: 1 });
    expect(await retryDocument(id, sessionId)).toBe(false);
  });

  it("reports only committed batches while indexing and resets after interruption", async () => {
    const id = crypto.randomUUID();
    const batch = getEnv().EMBED_BATCH_SIZE;
    const text = Array.from({ length: batch + 1 }, (_, i) => "# Глава " + i + "\nОписание").join("\n\n");
    await enqueueDocument(
      { id, sessionId: crypto.randomUUID(), title: "test.md", mime: "text/markdown" },
      Buffer.from(text),
    );
    const provider = embed.getEmbeddingProvider();
    let progress: Awaited<ReturnType<typeof state>> | undefined;
    vi.spyOn(embed, "getEmbeddingProvider").mockReturnValue({
      ...provider,
      async embedDocuments(texts) {
        if (texts.length === batch && !progress) {
          progress = await state(id);
          return provider.embedDocuments(texts);
        }
        progress = await state(id);
        throw new Error("offline");
      },
    });
    await processDocument(id);
    expect(progress).toMatchObject({ status: "embedding", processedChunks: batch, totalChunks: batch + 1 });
    expect(await state(id)).toMatchObject({ status: "queued", processedChunks: 0, totalChunks: null });
    expect(await getDb().select().from(chunks).where(eq(chunks.documentId, id))).toHaveLength(0);
  });

  it("counts pages and committed fragments in a real PDF", async () => {
    const id = crypto.randomUUID();
    await enqueueDocument(
      { id, sessionId: crypto.randomUUID(), title: "test.pdf", mime: "application/pdf" },
      await readFile("eval/docs/tarify-severnaya.pdf"),
    );
    await processDocument(id);
    const doc = await state(id);
    expect(doc.status).toBe("ready");
    expect(doc.pageCount).toBeGreaterThan(0);
    expect(doc.totalChunks).toBeGreaterThan(0);
    expect(doc.totalChunks).toBe(doc.processedChunks);
  });

  it("isolates daily and lifetime totals and includes free requests", async () => {
    const sessionId = crypto.randomUUID();
    expect(await usage.usageSummary(sessionId)).toMatchObject({
      today: 0,
      total: 0,
      byProvider: [],
      byKind: [],
    });
    const row = {
      sessionId,
      requestId: crypto.randomUUID(),
      model: "test",
      provider: "local",
      kind: "embed",
    };
    await getDb()
      .insert(usageLogs)
      .values([
        row,
        { ...row, provider: "test", kind: "chat", costRub: 0.125 },
        { ...row, provider: "old", costRub: 4, createdAt: new Date(Date.now() - 172800000) },
        { ...row, sessionId: crypto.randomUUID(), costRub: 10 },
      ]);
    const result = await usage.usageSummary(sessionId);
    expect(result.total).toBe(4.125);
    expect(result.today).toBe(0.125);
    expect(result.byKind[0]).toEqual({ key: "embed", costRub: 4, requests: 2 });
    expect(result.todayBreakdown.byProvider).toEqual([
      { key: "test", costRub: 0.125, requests: 1 },
      { key: "local", costRub: 0, requests: 1 },
    ]);
    expect(result.todayBreakdown.byKind[1]).toEqual({ key: "embed", costRub: 0, requests: 1 });
  });

  it("claims once, recovers interrupted embedding and removes incomplete batches", async () => {
    const { id } = await upload();
    const claims = await Promise.all([claimDocument(id), claimDocument(id)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    await getDb()
      .insert(chunks)
      .values({
        documentId: id,
        idx: 0,
        content: "partial",
        tokenCount: 1,
        embedding: embed.localEmbedding("partial"),
      });
    await getDb().update(documents).set({ status: "embedding" }).where(eq(documents.id, id));
    await expire(id);
    vi.spyOn(usage, "recordUsage").mockRejectedValueOnce(new Error("ledger offline"));
    await processDocument(id);
    expect(await state(id)).toMatchObject({
      status: "ready",
      attempts: 2,
      pageCount: null,
      processedChunks: 1,
      totalChunks: 1,
    });
    const saved = await getDb().select().from(chunks).where(eq(chunks.documentId, id));
    expect(saved).toHaveLength(1);
    expect(saved[0].content).toContain("Время");
  });

  it("stores only cited chunks, once per number, using the current response", async () => {
    const { id, sessionId } = await upload();
    await processDocument(id);
    const [chunk] = await getDb().select().from(chunks).where(eq(chunks.documentId, id));
    const source = {
      n: 1,
      documentId: id,
      chunkId: chunk.id,
      content: chunk.content,
      page: null,
      documentTitle: "test.md",
      heading: null,
      flagged: false,
      score: 0.9,
    };
    await persistChat({
      externalId: crypto.randomUUID(),
      previousId: null,
      sessionId,
      title: "Тест",
      history: [{ id: "a", role: "assistant", parts: [{ type: "text", text: "Факт [1]. Ещё [1]. [99]" }] }],
      sources: [source, { ...source, n: 2 }],
    });
    const citations = await getDb()
      .select()
      .from(messageCitations)
      .where(eq(messageCitations.chunkId, chunk.id));
    expect(citations.map((c) => c.rank)).toEqual([1]);
  });

  it("keeps ranks local to each reply and degrades deleted references without losing answers", async () => {
    const { id, sessionId } = await upload();
    const id2 = crypto.randomUUID();
    await enqueueDocument(
      { id: id2, sessionId, title: "other.md", mime: "text/markdown" },
      Buffer.from("Второй текст"),
    );
    await Promise.all([processDocument(id), processDocument(id2)]);
    const externalId = crypto.randomUUID();
    const base = { sessionId, externalId, title: "История" };
    for (const [i, doc] of [id, id2].entries()) {
      const [chunk] = await getDb().select().from(chunks).where(eq(chunks.documentId, doc));
      const prior = (await loadChat(sessionId, externalId))?.messages ?? [];
      await persistChat({
        ...base,
        previousId: prior.at(-1)?.id ?? null,
        history: [
          ...prior,
          { id: "q" + i, role: "user", parts: [{ type: "text", text: "Вопрос" }] },
          {
            id: "a" + i,
            role: "assistant",
            metadata: { inputTokens: 42 },
            parts: [{ type: "text", text: "Ответ [1]" }],
          },
        ],
        sources: [
          {
            n: 1,
            documentId: doc,
            chunkId: chunk.id,
            content: chunk.content,
            page: null,
            documentTitle: "test.md",
            heading: null,
            flagged: false,
            score: 0.9,
          },
        ],
      });
    }
    const restored = (await loadChat(sessionId, externalId))!;
    expect(restored.messages.map((m) => m.id)).toEqual(["q0", "a0", "q1", "a1"]);
    expect(restored.messages[1].parts.at(-1)).toMatchObject({ data: [{ documentId: id }] });
    expect(restored.messages[3].parts.at(-1)).toMatchObject({ data: [{ documentId: id2 }] });
    expect(await loadChat("stranger", externalId)).toBeNull();
    expect(await listChats(sessionId)).toHaveLength(1);
    await expect(
      persistChat({ ...base, previousId: "a0", history: restored.messages.slice(0, 2), sources: [] }),
    ).rejects.toThrow(ChatConflict);
    await deleteDocument(id, sessionId);
    const after = (await loadChat(sessionId, externalId))!;
    expect(after.messages[1].metadata).toMatchObject({ missingSources: [1], inputTokens: 42 });
    expect(after.messages[1].parts).toEqual([{ type: "text", text: "Ответ [1]" }]);
    expect(after.messages[3].parts.at(-1)).toMatchObject({ data: [{ documentId: id2 }] });
    await getDb().delete(chats).where(eq(chats.sessionId, sessionId));
    await expect(
      persistChat({ ...base, previousId: "a1", history: restored.messages, sources: [] }),
    ).rejects.toThrow(ChatConflict);
    expect(await listChats(sessionId)).toHaveLength(0);
  });

  it("cleans up an interrupted upload and protects an existing file on duplicate ID", async () => {
    const row = await upload();
    await expect(enqueueDocument(row, Buffer.from("replacement"))).rejects.toThrow();
    expect((await readUpload(row.id)).toString()).toContain("Время");
    await getDb().update(documents).set({ status: "uploading" }).where(eq(documents.id, row.id));
    await expire(row.id);
    await processDocument(row.id);
    expect(await state(row.id)).toBeUndefined();
    await expect(readUpload(row.id)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("stops embedding when the daily threshold has been reached", async () => {
    const { id } = await upload();
    vi.spyOn(usage, "assertWithinDailyLimit").mockRejectedValueOnce(new usage.DailyLimitError(51, 50));
    await processDocument(id);
    expect(await state(id)).toMatchObject({ status: "failed", attempts: 1 });
  });

  it("backs off and stops after three attempts", async () => {
    const { id } = await upload();
    await removeUpload(id);
    for (let attempt = 1; attempt <= 3; attempt++) {
      await expire(id);
      await processDocument(id);
      expect(await state(id)).toMatchObject({
        status: attempt === 3 ? "failed" : "queued",
        attempts: attempt,
      });
      expect(await claimDocument(id)).toBeUndefined();
    }
  });

  it("protects ownership and stops a worker when deleted during an embedding request", async () => {
    const { id, sessionId } = await upload();
    expect(await deleteDocument(id, crypto.randomUUID())).toBe(false);
    expect(await deleteDocument(id, "demo")).toBe(false);
    const provider = embed.getEmbeddingProvider();
    vi.spyOn(embed, "getEmbeddingProvider").mockReturnValue({
      ...provider,
      async embedDocuments(texts) {
        expect(await deleteDocument(id, sessionId)).toBe(true);
        return provider.embedDocuments(texts);
      },
    });
    await processDocument(id);
    expect(await state(id)).toBeUndefined();
    await expect(readUpload(id)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("retries a pending deletion when the file is already gone", async () => {
    const { id } = await upload();
    await removeUpload(id);
    await getDb().update(documents).set({ status: "deleting" }).where(eq(documents.id, id));
    await processDocument(id);
    expect(await state(id)).toBeUndefined();
  });

  function lead() {
    return {
      sessionId: crypto.randomUUID(),
      externalChatId: "chat",
      toolCallId: "call",
      requestId: "request",
      name: "Test",
      contact: "test@example.org",
      summary: "demo",
    };
  }

  it("only sends once on a double confirmation and mock CRM deduplicates receipts", async () => {
    const send = vi.fn(async (url: string, init: RequestInit) => receive(new Request(url, init)));
    vi.stubGlobal("fetch", send);
    const input = lead();
    await Promise.all([deliverLead(input), deliverLead(input)]);
    expect(await deliverLead(input)).toEqual({ webhookStatus: "sent" });
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    const original = await send.mock.results[0].value;
    if (!(original instanceof Response)) throw new Error("Expected a CRM response");
    expect(await original.json()).toEqual(await (await receive(new Request(url, init))).json());
  });

  it("does not resend after an ambiguous timeout", async () => {
    const send = vi.fn().mockRejectedValue(new Error("timeout"));
    vi.stubGlobal("fetch", send);
    const input = lead();
    expect(await deliverLead(input)).toEqual({ webhookStatus: "unknown" });
    expect(await deliverLead(input)).toEqual({ webhookStatus: "unknown" });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
