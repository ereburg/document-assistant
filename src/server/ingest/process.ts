import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { readUpload } from "./storage";
import { claimDocument, finishDeletion, lease } from "./queue";
import { chunkPages } from "./chunk";
import { detectDocumentKind } from "./detect";
import { getEmbeddingProvider } from "./embed";
import { parseDocument } from "./parse";
import { chunks, documents, ocrPages } from "@/server/db/schema";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/config/env";
import { logger } from "@/server/observability/logger";
import { reserveEmbedding, settleEmbedding, DailyLimitError, recordUsage } from "@/server/llm/usage";
import { isSuspicious } from "@/server/rag/guard";

class InvalidDocument extends Error {}

export async function processDocument(id?: string, requestId?: string) {
  const db = getDb();
  const job = await claimDocument(id);
  if (!job) return false;
  const documentId = job.id;
  if (job.deleting) {
    await finishDeletion(documentId);
    return true;
  }
  // Old workers must never overwrite a replacement claim or a pending deletion.
  const owner = and(eq(documents.id, documentId), eq(documents.claimId, job.claimId));
  const started = Date.now();
  let pageCount: number | null = null;
  try {
    const bytes = new Uint8Array(await readUpload(documentId));
    const detected = detectDocumentKind(bytes, job.title);
    if (!detected) throw new InvalidDocument("Формат файла не поддерживается");
    const pages = await parseDocument(
      bytes,
      detected.kind,
      async (page, count, layer) => {
        pageCount = count;
        await db.transaction(async (tx) => {
          const renewed = await tx
            .update(documents)
            .set({ pageCount: count, availableAt: lease })
            .where(owner);
          if (!renewed.rowCount) throw new Error("Document claim lost");
          if (layer) await tx.insert(ocrPages).values({ documentId, page, layer });
        });
      },
      job.userId,
    );
    pageCount = pages.length;
    const env = getEnv();
    const drafts = chunkPages(pages, { size: env.CHUNK_SIZE, overlap: env.CHUNK_OVERLAP });
    if (!drafts.length) throw new InvalidDocument("В файле не нашлось текста");
    const result = await db
      .update(documents)
      .set({
        status: "embedding",
        pageCount,
        totalChunks: drafts.length,
        processedChunks: 0,
        availableAt: lease,
      })
      .where(owner);
    if (!result.rowCount) return true;

    const embedder = getEmbeddingProvider();
    for (let offset = 0; offset < drafts.length; offset += env.EMBED_BATCH_SIZE) {
      const batch = drafts.slice(offset, offset + env.EMBED_BATCH_SIZE);
      const texts = batch.map((draft) => draft.content);
      const reservation =
        embedder.id === "openai-compatible"
          ? await reserveEmbedding(
              job.userId,
              embedder.model,
              texts.reduce((n, t) => n + Buffer.byteLength(t), 0),
              requestId ?? job.claimId,
            )
          : null;
      const embedded = await embedder.embedDocuments(texts);
      if (reservation) {
        if (embedded.degraded || embedded.tokens > 0)
          await settleEmbedding(reservation, embedded.tokens, Date.now() - started);
      } else
        await recordUsage({
          userId: job.userId,
          kind: "embed",
          provider: embedder.id,
          model: embedder.model,
          inputTokens: embedded.tokens,
          outputTokens: 0,
          latencyMs: Date.now() - started,
          requestId: requestId ?? job.claimId,
        }).catch(() => logger.error({ documentId }, "embedding usage not recorded"));
      const saved = await db.transaction(async (tx) => {
        const updated = await tx
          .update(documents)
          .set({ availableAt: lease, processedChunks: offset + batch.length })
          .where(owner);
        if (!updated.rowCount) return false;
        await tx.insert(chunks).values(
          batch.map((draft, index) => {
            const embedding = embedded.embeddings[index];

            return {
              ...draft,
              userId: job.userId,
              embeddingModel: embedding ? embedded.model : null,
              documentId,
              idx: offset + index,
              embedding: embedding ?? null,
              injectionFlag: isSuspicious(draft.content),
            };
          }),
        );
        return true;
      });
      if (!saved) return true;
    }
    await db.update(documents).set({ status: "ready", claimId: null }).where(owner);
  } catch (error) {
    const permanent = error instanceof InvalidDocument || error instanceof DailyLimitError;
    const retry = job.attempts < 3 && !permanent;
    logger.warn({ documentId, retry, attempt: job.attempts }, "indexing failed");
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(documents)
        .set({
          processedChunks: 0,
          totalChunks: null,
          pageCount,
          claimId: null,
          status: retry ? "queued" : "failed",
          error: retry ? null : permanent ? error.message : "Не удалось обработать документ",
          availableAt: sql`now() + ${job.attempts * 10} * interval '1 second'`,
        })
        .where(owner);
      if (updated.rowCount) {
        await tx.delete(chunks).where(eq(chunks.documentId, documentId));
        await tx.delete(ocrPages).where(eq(ocrPages.documentId, documentId));
      }
    });
  }
  return true;
}
