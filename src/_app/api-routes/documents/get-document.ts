import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { getDb } from "@/server/db/client";
import { chunks, documents, ocrPages } from "@/server/db/schema";
import { jsonError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().uuid() });

export const GET = withApiUser(async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const parsed = paramsSchema.safeParse(await context.params);
  if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
  const db = getDb();
  const [document] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, parsed.data.id), visibleDocumentsFilter(user.id)));
  if (!document) return jsonError(404, "not_found", "Документ не найден");
  const detail = {
    id: document.id,
    originalPdf: document.mime === "application/pdf",
    processedChunks: document.processedChunks,
    totalChunks: document.totalChunks,
    demo: document.isDemoCorpus,
    title: document.title,
    mime: document.mime,
    sizeBytes: document.sizeBytes,
    status: document.status,
    error: document.error,
    pageCount: document.pageCount,
    createdAt: document.createdAt.toISOString(),
  };
  if (document.status !== "ready") return Response.json({ document: detail, ocrPages: [], chunks: [] });
  const fragmentRows = await db
    .select({
      id: chunks.id,
      idx: chunks.idx,
      content: chunks.content,
      heading: chunks.heading,
      page: chunks.page,
      tokenCount: chunks.tokenCount,
    })
    .from(chunks)
    .where(and(eq(chunks.documentId, document.id), eq(chunks.userId, document.userId)))
    .orderBy(asc(chunks.idx));
  const layers = await db
    .select({ page: ocrPages.page })
    .from(ocrPages)
    .where(eq(ocrPages.documentId, document.id));
  return Response.json({ document: detail, ocrPages: layers.map((l) => l.page), chunks: fragmentRows });
});
