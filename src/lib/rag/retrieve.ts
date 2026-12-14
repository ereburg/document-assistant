import { and, cosineDistance, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { chunks, documents } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { getEmbeddingProvider } from "@/lib/ingest/embed";
import type { CitationSource } from "./types";

export type RetrievalResult = {
  sources: CitationSource[];
  embeddingTokens: number;
  latencyMs: number;
  provider: string;
  model: string;
};

export async function retrieve(question: string, sessionId: string): Promise<RetrievalResult> {
  const env = getEnv();
  const embedder = getEmbeddingProvider();
  const started = Date.now();
  const embedded = await embedder.embedQuery(question);
  const similarity = sql<number>`1 - (${cosineDistance(chunks.embedding, embedded.embedding)})`;
  const rows = await getDb()
    .select({
      chunkId: chunks.id,
      documentId: documents.id,
      documentTitle: documents.title,
      heading: chunks.heading,
      page: chunks.page,
      content: chunks.content,
      score: similarity,
      flagged: chunks.injectionFlag,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(
      and(
        inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
        eq(documents.status, "ready"),
        gt(similarity, env.RETRIEVAL_MIN_SIMILARITY),
      ),
    )
    .orderBy(desc(similarity))
    .limit(env.RETRIEVAL_TOP_K);

  return {
    sources: rows.map((row, index) => ({
      n: index + 1,
      chunkId: row.chunkId,
      documentId: row.documentId,
      documentTitle: row.documentTitle,
      heading: row.heading,
      page: row.page,
      content: row.content,
      score: Number(row.score),
      flagged: row.flagged,
    })),
    embeddingTokens: embedded.tokens,
    latencyMs: Date.now() - started,
    provider: embedder.id,
    model: embedder.model,
  };
}
