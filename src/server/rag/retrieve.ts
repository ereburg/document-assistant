import "server-only";

import type { UIMessage } from "ai";
import { and, cosineDistance, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { getEnv } from "@/server/config/env";
import { reserveEmbedding, settleEmbedding, DailyLimitError } from "@/server/llm/usage";
import { getEmbeddingProvider } from "@/server/ingest/embed";
import { tokenize } from "@/server/llm/extractive";
import { alternativeTerms, evidenceFor } from "./evidence";
import { reciprocalRankFusion } from "./rrf";
import { chatIntent, previousCitationChunkIds, userTexts } from "./query-context";
import type { CitationSource } from "./types";

export type RetrieveMode = "vector" | "hybrid" | "fts-fallback" | "overview" | "context";

export type RetrievalResult = {
  sources: CitationSource[];
  accounted?: boolean;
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
  demo?: boolean;
  heading: string | null;
  page: number | null;
  content: string;
  flagged: boolean;
  score: number;
};

export type LibraryScope = { space: "personal" | "examples"; ids?: string[] };
// Low-level callers can still select individual visible documents.
type Selection = string | string[] | LibraryScope | null;

function readyFilter(userId: string, selection?: Selection) {
  const scope = selection && typeof selection === "object" && !Array.isArray(selection) ? selection : null;
  const ids = typeof selection === "string" ? [selection] : Array.isArray(selection) ? selection : scope?.ids;
  return and(
    visibleDocumentsFilter(userId),
    eq(documents.status, "ready"),
    scope ? eq(documents.isDemoCorpus, scope.space === "examples") : undefined,
    ids && inArray(documents.id, ids),
  );
}

export async function selectedSpace(userId: string, ids: string[]): Promise<LibraryScope["space"] | null> {
  if (!ids.length) return null;
  const rows = await getDb()
    .select({ demo: documents.isDemoCorpus })
    .from(documents)
    .where(readyFilter(userId, ids));
  if (rows.length !== new Set(ids).size || rows.some((row) => row.demo !== rows[0].demo)) return null;
  return rows[0].demo ? "examples" : "personal";
}

function toSource(hit: Hit, index: number): CitationSource {
  return {
    n: index + 1,
    chunkId: hit.chunkId,
    documentId: hit.documentId,
    documentTitle: hit.documentTitle,
    demo: hit.demo,
    heading: hit.heading,
    page: hit.page,
    content: hit.content,
    score: hit.score,
    flagged: hit.flagged,
  };
}

async function textSearch(
  userId: string,
  question: string,
  documentId: Selection | undefined,
  limit: number,
) {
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
      demo: documents.isDemoCorpus,
      heading: chunks.heading,
      page: chunks.page,
      content: chunks.content,
      flagged: chunks.injectionFlag,
      score: sql<number>`ts_rank_cd(${chunks.tsv}, (${tsQuery}))`,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(and(readyFilter(userId, documentId), sql`${chunks.tsv} @@ (${tsQuery})`))
    .orderBy(desc(sql`ts_rank_cd(${chunks.tsv}, (${tsQuery}))`), documents.title, chunks.idx, chunks.id)
    .limit(limit);
  return textRows.map((row) => ({ ...row, score: Number(row.score) }));
}

export async function retrieve(
  question: string,
  userId: string,
  mode: RetrieveMode = "hybrid",
  documentId?: Selection,
  requestId?: string,
): Promise<RetrievalResult> {
  const env = getEnv();
  const embedder = getEmbeddingProvider();
  const started = Date.now();
  let reservation: string | undefined;
  if (mode !== "fts-fallback" && embedder.id === "openai-compatible") {
    try {
      reservation = await reserveEmbedding(
        userId,
        embedder.model,
        Buffer.byteLength(question),
        requestId || crypto.randomUUID(),
      );
    } catch (error) {
      if (!(error instanceof DailyLimitError)) throw error;
      mode = "fts-fallback";
    }
  }
  const embedded =
    mode === "fts-fallback"
      ? { embedding: null, tokens: 0, degraded: true }
      : await embedder.embedQuery(question);
  if (reservation && (embedded.degraded || embedded.tokens > 0))
    await settleEmbedding(reservation, embedded.tokens, Date.now() - started);
  const db = getDb();
  let vectorHits: Hit[] = [];
  if (embedded.embedding) {
    const similarity = sql<number>`1 - (${cosineDistance(chunks.embedding, embedded.embedding)})`;
    const vectorRows = await db
      .select({
        chunkId: chunks.id,
        documentId: documents.id,
        documentTitle: documents.title,
        demo: documents.isDemoCorpus,
        heading: chunks.heading,
        page: chunks.page,
        content: chunks.content,
        flagged: chunks.injectionFlag,
        score: similarity,
      })
      .from(chunks)
      .innerJoin(documents, eq(chunks.documentId, documents.id))
      .where(
        and(
          readyFilter(userId, documentId),
          isNotNull(chunks.embedding),
          eq(chunks.embeddingModel, embedder.model),
          gt(similarity, env.RETRIEVAL_MIN_SIMILARITY),
        ),
      )
      .orderBy(desc(similarity), documents.title, chunks.idx, chunks.id)
      .limit(env.RETRIEVAL_TOP_K);
    vectorHits = vectorRows.map((row) => ({ ...row, score: Number(row.score) }));
  }

  const useHybrid = mode !== "vector";
  let textHits =
    useHybrid || !embedded.embedding
      ? await textSearch(userId, question, documentId, env.RETRIEVAL_TOP_K)
      : [];
  if (useHybrid || !embedded.embedding) {
    const supports = evidenceFor(question);
    const relevant = (hit: Hit) => supports(hit.content, hit.heading, hit.documentTitle);
    textHits = textHits.filter(relevant);
    if (!textHits.length) {
      const alternatives = alternativeTerms(question);
      if (alternatives)
        textHits = (await textSearch(userId, alternatives, documentId, env.RETRIEVAL_TOP_K)).filter(relevant);
    }
    const lexical = new Set(textHits.map((hit) => hit.chunkId));
    vectorHits = vectorHits.filter(
      (hit) => relevant(hit) && (lexical.has(hit.chunkId) || (embedder.id !== "local" && hit.score >= 0.4)),
    );
  }
  let hits = vectorHits;
  let resolvedMode: RetrieveMode = embedded.embedding ? mode : "fts-fallback";

  if ((useHybrid || !embedded.embedding) && (vectorHits.length > 0 || textHits.length > 0)) {
    if (vectorHits.length > 0 && textHits.length > 0) {
      const fused = reciprocalRankFusion(
        (embedder.id === "local" ? [textHits, vectorHits] : [vectorHits, textHits]).map((leg) =>
          leg.map((row) => ({ id: row.chunkId, item: row })),
        ),
      );
      hits = fused.slice(0, env.RETRIEVAL_TOP_K).map((entry) => ({ ...entry.item, score: entry.score }));
      resolvedMode = "hybrid";
    } else if (textHits.length > 0) {
      hits = textHits.slice(0, env.RETRIEVAL_TOP_K);
      resolvedMode = vectorHits.length === 0 ? "fts-fallback" : "hybrid";
    }
  }

  if (useHybrid && hits.length > 1) {
    // Full quoted passages take precedence over a topical match, including demo files.
    const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
    const query = normalize(question);
    const exact = (hit: Hit) => Number(normalize(hit.content) === query);
    // A format hint breaks ties between topical passages. It never expands the search scope.
    const formats = new Set(
      query
        .split(/[^\p{L}\p{N}]+/u)
        .map((token) => (token === "word" ? "docx" : token))
        .filter((token) => ["docx", "pdf", "txt", "md"].includes(token)),
    );
    const formatMatch = (hit: Hit) => Number(formats.has(hit.documentTitle.toLowerCase().split(".").at(-1)!));
    hits.sort((left, right) => exact(right) - exact(left) || formatMatch(right) - formatMatch(left));
  }
  return {
    sources: hits.map(toSource),
    accounted: !!reservation,
    embeddingTokens: embedded.tokens,
    latencyMs: Date.now() - started,
    provider: embedded.embedding ? embedder.id : "fts",
    model: embedded.embedding ? embedder.model : "fts",
    mode: resolvedMode,
  };
}

async function chunksByIds(userId: string, chunkIds: string[], documentId?: Selection) {
  if (chunkIds.length === 0) return [] as CitationSource[];
  const db = getDb();
  const rows = await db
    .select({
      chunkId: chunks.id,
      documentId: documents.id,
      documentTitle: documents.title,
      demo: documents.isDemoCorpus,
      heading: chunks.heading,
      page: chunks.page,
      content: chunks.content,
      flagged: chunks.injectionFlag,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(and(readyFilter(userId, documentId), inArray(chunks.id, chunkIds)));
  const byId = new Map(rows.map((row) => [row.chunkId, row]));
  return chunkIds
    .flatMap((chunkId) => {
      const row = byId.get(chunkId);
      if (!row) return [];
      return [{ ...row, score: 1 }];
    })
    .map(toSource);
}

async function overviewSources(userId: string, documentId?: Selection) {
  const db = getDb();
  const rows = await db
    .select({
      chunkId: chunks.id,
      documentId: documents.id,
      documentTitle: documents.title,
      demo: documents.isDemoCorpus,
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
  documentId?: Selection,
  requestId?: string,
): Promise<RetrievalResult> {
  const latest = userTexts(messages).at(-1) ?? "";
  const intent = chatIntent(messages);
  if (intent === "overview") {
    const started = Date.now();
    const sources = await overviewSources(userId, documentId);
    return {
      sources,
      embeddingTokens: 0,
      latencyMs: Date.now() - started,
      provider: "overview",
      model: "overview",
      mode: "overview",
    };
  }

  if (intent === "context") {
    // Re-check the current owner and scope. Never use client-supplied citation text.
    const started = Date.now();
    const sources = await chunksByIds(userId, previousCitationChunkIds(messages), documentId);
    // If the user removed or deselected every cited source, a fresh lookup
    // could silently replace the prior answer with a different document.
    return {
      sources,
      embeddingTokens: 0,
      latencyMs: Date.now() - started,
      provider: "context",
      model: "context",
      mode: "context",
    };
  }
  return retrieve(latest, userId, "hybrid", documentId, requestId);
}
