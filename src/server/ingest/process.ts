import "server-only";

import { and, eq } from "drizzle-orm";
import { readUpload } from "./storage";
import { chunkPages } from "./chunk";
import { detectDocumentKind } from "./detect";
import { getEmbeddingProvider } from "./embed";
import { parseDocument } from "./parse";
import { chunks, documents } from "@/server/db/schema";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/config/env";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { recordUsage } from "@/server/llm/usage";
import { humanizeServerError } from "@/server/observability/humanize";
import { isSuspicious } from "@/server/rag/guard";

function failureMessage(error: unknown) {
  return humanizeServerError(
    error,
    "Не удалось прочитать файл. Проверьте, что это PDF, DOCX или Markdown с текстом.",
  ).slice(0, 500);
}

export async function processDocument(documentId: string, requestId: string) {
  const db = getDb();
  const claimed = await db
    .update(documents)
    .set({ status: "parsing", error: null })
    .where(and(eq(documents.id, documentId), eq(documents.status, "queued")))
    .returning({ id: documents.id, title: documents.title, userId: documents.userId });
  const document = claimed[0];
  if (!document) return;

  const started = Date.now();
  try {
    const bytes = new Uint8Array(await readUpload(documentId));
    const detected = detectDocumentKind(bytes, document.title);
    if (!detected) throw new Error("Файл не похож на PDF, DOCX или Markdown");

    const pages = await parseDocument(bytes, detected.kind);
    if (pages.length === 0) throw new Error("В файле не нашлось текста");

    const env = getEnv();
    const drafts = chunkPages(pages, { size: env.CHUNK_SIZE, overlap: env.CHUNK_OVERLAP });
    if (drafts.length === 0) throw new Error("После очистки не осталось фрагментов");

    await db
      .update(documents)
      .set({ status: "embedding", pageCount: pages.length })
      .where(eq(documents.id, documentId));

    const embedder = getEmbeddingProvider();
    const batchSize = env.EMBED_BATCH_SIZE;
    let tokenTotal = 0;
    for (let offset = 0; offset < drafts.length; offset += batchSize) {
      const batch = drafts.slice(offset, offset + batchSize);
      const embedded = await embedder.embedDocuments(batch.map((draft) => draft.content));
      tokenTotal += embedded.tokens;
      await db.insert(chunks).values(
        batch.map((draft, index) => ({
          documentId,
          userId: document.userId,
          idx: offset + index,
          content: draft.content,
          heading: draft.heading,
          page: draft.page,
          tokenCount: draft.tokenCount,
          embedding: embedded.embeddings[index] ?? null,
          embeddingModel: embedded.embeddings[index] ? embedded.model : null,
          injectionFlag: isSuspicious(draft.content),
        })),
      );
    }

    await db
      .update(documents)
      .set({ status: "ready", error: null, pageCount: pages.length })
      .where(eq(documents.id, documentId));
    await recordUsage({
      userId: document.userId,
      kind: "embed",
      provider: embedder.id === "platform-embed" ? "platform-embed" : embedder.id,
      model: embedder.id === "platform-embed" ? "platform-embed" : embedder.model,
      inputTokens: tokenTotal,
      outputTokens: 0,
      latencyMs: Date.now() - started,
      requestId,
    });
    logger.info({ documentId, chunks: drafts.length, provider: embedder.id }, "document indexed");
  } catch (error) {
    logger.error({ ...safeErrorFields(error), documentId }, "document indexing failed");
    await db.delete(chunks).where(eq(chunks.documentId, documentId));
    await db
      .update(documents)
      .set({ status: "failed", error: failureMessage(error) })
      .where(eq(documents.id, documentId));
  }
}
