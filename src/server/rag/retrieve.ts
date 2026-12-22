import "server-only";

import type { UIMessage } from "ai";
import { and, cosineDistance, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { getEnv } from "@/server/config/env";
import { getEmbeddingProvider } from "@/server/ingest/embed";
import { tokenize } from "@/server/llm/extractive";
import { reciprocalRankFusion } from "./rrf";
import { buildRetrievalQuery, isFollowUpQuestion, isOverviewQuestion, previousCitationSources, userTexts } from "./query-context";
import type { CitationSource } from "./types";

export type RetrieveMode = "vector" | "hybrid" | "fts-fallback";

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

function readyFilter(userId: string, documentId?: string | null) {
  const owner = and(visibleDocumentsFilter(userId), eq(documents.status, "ready"));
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

async function textSearch(userId: string, question: string, documentId: string | null | undefined, limit: number) {
  const tokens = tokenize(question).slice(0, 12);
  const tsQuery = tokens.length
    ? sql.join(
        tokens.map((token) => sql`plainto_tsquery('russian', ${token})`),
        sql` || `,
      )
    : null;
  if (!tsQuery) return [] as Hit[];
  const db = getDb();
  const textRows = await db
    .select({
      chunkId: chunks.id,
      documentId: documents.id,
      documentTitle: documents.title,
      heading: chunks.heading,
      page: chunks.page,
      content: chunks.content,
      flagged: chunks.injectionFlag,
      score: sql<number>`ts_rank_cd(${chunks.tsv}, (${tsQuery}))`,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(and(readyFilter(userId, documentId), sql`${chunks.tsv} @@ (${tsQuery})`))
    .orderBy(desc(sql`ts_rank_cd(${chunks.tsv}, (${tsQuery}))`))
    .limit(limit);
  return textRows.map((row) => ({ ...row, score: Number(row.score) }));
}

export async function retrieve(
  question: string,
  userId: string,
  mode: RetrieveMode = "hybrid",
  documentId?: string | null,
): Promise<RetrievalResult> {
  const env = getEnv();
  const embedder = getEmbeddingProvider();
  const started = Date.now();
  const embedded = mode === "fts-fallback" ? { embedding: null, tokens: 0, degraded: true } : await embedder.embedQuery(question);
  const db = getDb();
  let vectorHits: Hit[] = [];
  if (embedded.embedding) {
    const similarity = sql<number>`1 - (${cosineDistance(chunks.embedding, embedded.embedding)})`;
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
      .where(and(readyFilter(userId, documentId), isNotNull(chunks.embedding), gt(similarity, env.RETRIEVAL_MIN_SIMILARITY)))
      .orderBy(desc(similarity))
      .limit(env.RETRIEVAL_TOP_K);
    vectorHits = vectorRows.map((row) => ({ ...row, score: Number(row.score) }));
  }

  const useHybrid = mode !== "vector";
  const textHits = useHybrid || !embedded.embedding ? await textSearch(userId, question, documentId, env.RETRIEVAL_TOP_K) : [];
  let hits = vectorHits;
  let resolvedMode: RetrieveMode = embedded.embedding ? mode : "fts-fallback";

  if ((useHybrid || !embedded.embedding) && (vectorHits.length > 0 || textHits.length > 0)) {
    if (vectorHits.length > 0 && textHits.length > 0) {
      const fused = reciprocalRankFusion(
        [vectorHits, textHits].map((leg) => leg.map((row) => ({ id: row.chunkId, item: row }))),
      );
      hits = fused.slice(0, env.RETRIEVAL_TOP_K).map((entry) => ({ ...entry.item, score: entry.score }));
      resolvedMode = "hybrid";
    } else if (textHits.length > 0) {
      hits = textHits.slice(0, env.RETRIEVAL_TOP_K);
      resolvedMode = vectorHits.length === 0 ? "fts-fallback" : "hybrid";
    }
  }

  return {
    sources: hits.map(toSource),
    embeddingTokens: embedded.tokens,
    latencyMs: Date.now() - started,
    provider: embedded.embedding ? embedder.id : "fts",
    model: embedded.embedding ? embedder.model : "fts",
    mode: resolvedMode,
  };
}

async function overviewSources(userId: string, documentId?: string | null) {
  const db = getDb();
  const rows = await db
    .select({
      chunkId: chunks.id,
      documentId: documents.id,
      documentTitle: documents.title,
      heading: chunks.heading,
      page: chunks.page,
      content: chunks.content,
      flagged: chunks.injectionFlag,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(and(readyFilter(userId, documentId), eq(chunks.idx, 0)))
    .orderBy(documents.title)
    .limit(8);
  return rows.map((row, index) =>
    toSource(
      {
        ...row,
        score: 1,
      },
      index,
    ),
  );
}

export async function retrieveForChat(
  messages: UIMessage[],
  userId: string,
  documentId?: string | null,
): Promise<RetrievalResult> {
  const latest = userTexts(messages).at(-1) ?? "";
  if (isOverviewQuestion(latest)) {
    const started = Date.now();
    const sources = await overviewSources(userId, documentId);
    return {
      sources,
      embeddingTokens: 0,
      latencyMs: Date.now() - started,
      provider: "overview",
      model: "overview",
      mode: "fts-fallback",
    };
  }

  const query = buildRetrievalQuery(messages);
  const found = await retrieve(query || latest, userId, "hybrid", documentId);
  if (found.sources.length > 0 || !isFollowUpQuestion(latest)) return found;
  const prior = previousCitationSources(messages);
  if (prior.length === 0) return found;
  return { ...found, sources: prior.map((source, index) => ({ ...source, n: index + 1 })) };
}
