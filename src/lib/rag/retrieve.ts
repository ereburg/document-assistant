import { and, cosineDistance, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { chunks, documents } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { getEmbeddingProvider } from "@/lib/ingest/embed";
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

function readyFilter(sessionId: string, ids?: string[]) {
  return and(
    ids ? inArray(documents.id, ids) : undefined,
    inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
    eq(documents.status, "ready"),
  );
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

export async function compareSearch(question: string, sessionId: string, includeText = true, ids?: string[]) {
  const env = getEnv();
  const embedder = getEmbeddingProvider();
  const started = performance.now();
  const embedded = await embedder.embedQuery(question);
  const embeddedAt = performance.now();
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
    .where(and(readyFilter(sessionId, ids), gt(similarity, env.RETRIEVAL_MIN_SIMILARITY)))
    .orderBy(desc(similarity))
    .limit(env.RETRIEVAL_TOP_K);

  const vectorHits: Hit[] = vectorRows.map((row) => ({ ...row, score: Number(row.score) }));
  const vectorAt = performance.now();
  let textMs = 0;
  let hits = vectorHits;
  let textHits: Hit[] = [];

  if (includeText) {
    const tsQuery = sql`plainto_tsquery('russian', ${question})`;
    const textRank = sql<number>`ts_rank(${chunks.tsv}, ${tsQuery})`;
    const textRows = await db
      .select({
        chunkId: chunks.id,
        documentId: documents.id,
        documentTitle: documents.title,
        heading: chunks.heading,
        page: chunks.page,
        content: chunks.content,
        flagged: chunks.injectionFlag,
        score: textRank,
      })
      .from(chunks)
      .innerJoin(documents, eq(chunks.documentId, documents.id))
      .where(and(readyFilter(sessionId, ids), sql`${chunks.tsv} @@ ${tsQuery}`))
      .orderBy(desc(textRank))
      .limit(env.RETRIEVAL_TOP_K);
    textHits = textRows.map((row) => ({ ...row, score: Number(row.score) }));
    textMs = performance.now() - vectorAt;
    const fused = reciprocalRankFusion(
      [vectorHits, textHits].map((leg) =>
        leg.map((row) => ({ id: row.chunkId, item: { ...row, score: Number(row.score) } })),
      ),
    );
    hits = fused.slice(0, env.RETRIEVAL_TOP_K).map((entry) => ({ ...entry.item, score: entry.score }));
  }

  const end = performance.now();
  return {
    vector: vectorHits.map(toSource),
    fts: textHits.map(toSource),
    hybrid: hits.map(toSource),
    ms: { vector: vectorAt - started, fts: textMs, hybrid: end - started, embedding: embeddedAt - started },
    embeddingTokens: embedded.tokens,
    provider: embedder.id,
    model: embedder.model,
  };
}

export async function retrieve(
  question: string,
  sessionId: string,
  mode: RetrieveMode = "hybrid",
  ids?: string[],
): Promise<RetrievalResult> {
  const result = await compareSearch(question, sessionId, mode === "hybrid", ids);
  return {
    sources: result[mode],
    embeddingTokens: result.embeddingTokens,
    latencyMs: Math.round(result.ms[mode]),
    provider: result.provider,
    model: result.model,
    mode,
  };
}
