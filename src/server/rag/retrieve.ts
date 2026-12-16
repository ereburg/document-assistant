import { and, cosineDistance, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { getEnv } from "@/server/config/env";
import { getEmbeddingProvider } from "@/server/ingest/embed";
import { tokenize } from "@/server/llm/extractive";
import { reciprocalRankFusion } from "./rrf";
import type { CitationSource } from "./types";

export type RetrieveMode = "vector" | "hybrid";

export type RetrievalResult = {
  sources: CitationSource[];
  embeddingTokens: number;
  latencyMs: number;
  provider: string;
  model: string;
  mode: RetrieveMode;
};

type Hit = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  heading: string | null;
  page: number | null;
  content: string;
  flagged: boolean;
  score: number;
};

function readyFilter(sessionId: string, documentId?: string | null) {
  const owner = and(inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]), eq(documents.status, "ready"));
  return documentId ? and(owner, eq(documents.id, documentId)) : owner;
}

function toSource(hit: Hit, index: number): CitationSource {
  return {
    n: index + 1,
    chunkId: hit.chunkId,
    documentId: hit.documentId,
    documentTitle: hit.documentTitle,
    heading: hit.heading,
    page: hit.page,
    content: hit.content,
    score: hit.score,
    flagged: hit.flagged,
  };
}

export async function retrieve(
  question: string,
  sessionId: string,
  mode: RetrieveMode = "hybrid",
  documentId?: string | null,
): Promise<RetrievalResult> {
  const env = getEnv();
  const embedder = getEmbeddingProvider();
  const started = Date.now();
  const embedded = await embedder.embedQuery(question);
  const similarity = sql<number>`1 - (${cosineDistance(chunks.embedding, embedded.embedding)})`;
  const db = getDb();
  const vectorRows = await db
    .select({
      chunkId: chunks.id,
      documentId: documents.id,
      documentTitle: documents.title,
      heading: chunks.heading,
      page: chunks.page,
      content: chunks.content,
      flagged: chunks.injectionFlag,
      score: similarity,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(and(readyFilter(sessionId, documentId), gt(similarity, env.RETRIEVAL_MIN_SIMILARITY)))
    .orderBy(desc(similarity))
    .limit(env.RETRIEVAL_TOP_K);

  const vectorHits: Hit[] = vectorRows.map((row) => ({ ...row, score: Number(row.score) }));
  let hits = vectorHits;

  if (mode === "hybrid") {
    const tokens = tokenize(question).slice(0, 12);
    const tsQuery = tokens.length
      ? sql.join(
          tokens.map((token) => sql`plainto_tsquery('russian', ${token})`),
          sql` || `,
        )
      : null;
    const textRows = tsQuery
      ? await db
          .select({
            chunkId: chunks.id,
            documentId: documents.id,
            documentTitle: documents.title,
            heading: chunks.heading,
            page: chunks.page,
            content: chunks.content,
            flagged: chunks.injectionFlag,
            score: sql<number>`ts_rank(${chunks.tsv}, (${tsQuery}))`,
          })
          .from(chunks)
          .innerJoin(documents, eq(chunks.documentId, documents.id))
          .where(and(readyFilter(sessionId, documentId), sql`${chunks.tsv} @@ (${tsQuery})`))
          .orderBy(desc(sql`ts_rank(${chunks.tsv}, (${tsQuery}))`))
          .limit(env.RETRIEVAL_TOP_K)
      : [];
    const fused = reciprocalRankFusion(
      [vectorHits, textRows].map((leg) => leg.map((row) => ({ id: row.chunkId, item: { ...row, score: Number(row.score) } }))),
    );
    hits = fused.slice(0, env.RETRIEVAL_TOP_K).map((entry) => ({ ...entry.item, score: entry.score }));
  }

  return {
    sources: hits.map(toSource),
    embeddingTokens: embedded.tokens,
    latencyMs: Date.now() - started,
    provider: embedder.id,
    model: embedder.model,
    mode,
  };
}
