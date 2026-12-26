import { eq, sql } from "drizzle-orm";
import { getDb, getPool } from "../src/lib/db/client";
import { chunks, documents } from "../src/lib/db/schema";
import { DEMO_SESSION_ID } from "../src/lib/db/constants";
import { getEnv } from "../src/lib/env";
import { getEmbeddingProvider } from "../src/lib/ingest/embed";

const env = getEnv();
if (!new URL(env.DATABASE_URL).pathname.endsWith("_test")) throw new Error("Use a dedicated *_test database");
const provider = getEmbeddingProvider();
try {
  const db = getDb();
  const corpus = () =>
    db
      .select({
        id: chunks.id,
        content: chunks.content,
        owner: documents.sessionId,
        status: documents.status,
      })
      .from(chunks)
      .innerJoin(documents, eq(chunks.documentId, documents.id))
      .orderBy(chunks.id);
  const rows = await corpus();
  if (!rows.length || rows.some((r) => r.owner !== DEMO_SESSION_ID || r.status !== "ready"))
    throw new Error("Expected an isolated ready demo corpus");
  const vectors: number[][] = [];
  for (let i = 0; i < rows.length; i += env.EMBED_BATCH_SIZE) {
    const texts = rows.slice(i, i + env.EMBED_BATCH_SIZE).map((r) => r.content);
    const { embeddings } = await provider.embedDocuments(texts);
    if (embeddings.length !== texts.length) throw new Error("Missing embeddings");
    vectors.push(...embeddings);
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`lock table documents, chunks in share row exclusive mode`);
    const current = await tx
      .select({
        id: chunks.id,
        content: chunks.content,
        owner: documents.sessionId,
        status: documents.status,
      })
      .from(chunks)
      .innerJoin(documents, eq(chunks.documentId, documents.id))
      .orderBy(chunks.id);
    if (JSON.stringify(rows) !== JSON.stringify(current)) throw new Error("Corpus changed");
    for (const [i, row] of rows.entries()) {
      await tx.update(chunks).set({ embedding: vectors[i] }).where(eq(chunks.id, row.id));
    }
  });
  console.log(provider.model, rows.length);
} finally {
  await getPool().end();
}
