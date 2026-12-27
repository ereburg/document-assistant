import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chunks, documents, user } from "@/server/db/schema";
import { localEmbedding } from "@/server/ingest/embed";
import { resetEnvCache } from "@/server/config/env";
import { retrieve } from "./retrieve";

describe("hybrid rag isolation", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("returns only the caller documents plus the demo corpus", async () => {
    const db = getDb();
    await db.insert(user).values([
      { id: "rag-alice", name: "Alice", email: "rag-alice@example.com", emailVerified: true },
      { id: "rag-bob", name: "Bob", email: "rag-bob@example.com", emailVerified: true },
    ]);
    const aliceDoc = crypto.randomUUID();
    const bobDoc = crypto.randomUUID();
    await db.insert(documents).values([
      {
        id: aliceDoc,
        userId: "rag-alice",
        title: "alice.md",
        mime: "text/markdown",
        sizeBytes: 10,
        status: "ready",
      },
      {
        id: bobDoc,
        userId: "rag-bob",
        title: "bob.md",
        mime: "text/markdown",
        sizeBytes: 10,
        status: "ready",
      },
    ]);
    const aliceText = "Секретный телефон Алисы 111";
    const bobText = "Секретный телефон Боба 222";
    await db.insert(chunks).values([
      {
        documentId: aliceDoc,
        userId: "rag-alice",
        idx: 0,
        content: aliceText,
        tokenCount: 4,
        embedding: localEmbedding(aliceText),
        embeddingModel: "local-hash",
      },
      {
        documentId: bobDoc,
        userId: "rag-bob",
        idx: 0,
        content: bobText,
        tokenCount: 4,
        embedding: localEmbedding(bobText),
        embeddingModel: "local-hash",
      },
    ]);

    const alice = await retrieve("телефон Алисы", "rag-alice", "hybrid");
    expect(alice.sources.some((source) => source.content.includes("Алисы"))).toBe(true);
    expect(alice.sources.some((source) => source.content.includes("Боба"))).toBe(false);

    const bob = await retrieve("телефон Боба", "rag-bob", "hybrid");
    expect(bob.sources.some((source) => source.content.includes("Боба"))).toBe(true);
    expect(bob.sources.some((source) => source.content.includes("Алисы"))).toBe(false);

    await db.delete(documents).where(eq(documents.id, aliceDoc));
    await db.delete(documents).where(eq(documents.id, bobDoc));
  });

  it("falls back to full-text search when a chunk has no embedding", async () => {
    const db = getDb();
    const documentId = crypto.randomUUID();
    await db.insert(documents).values({
      id: documentId,
      userId: "rag-alice",
      title: "fts.md",
      mime: "text/markdown",
      sizeBytes: 10,
      status: "ready",
    });
    await db.insert(chunks).values({
      documentId,
      userId: "rag-alice",
      idx: 0,
      content: "Регистратура клиники Северная работает до двадцати часов",
      tokenCount: 8,
      embedding: null,
    });
    const found = await retrieve("регистратура клиники", "rag-alice", "hybrid", documentId);
    expect(found.sources.length).toBeGreaterThan(0);
    expect(found.mode === "fts-fallback" || found.mode === "hybrid").toBe(true);
    await db.delete(documents).where(eq(documents.id, documentId));
  });
});
