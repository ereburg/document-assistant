import { desc, eq, sql } from "drizzle-orm";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { jsonError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

export const GET = withApiUser(async (_request, user) => {
  try {
    const db = getDb();
    const counts = await db
      .select({ documentId: chunks.documentId, count: sql<number>`count(*)::int` })
      .from(chunks)
      .innerJoin(documents, eq(chunks.documentId, documents.id))
      .where(visibleDocumentsFilter(user.id))
      .groupBy(chunks.documentId);
    const countById = new Map(counts.map((row) => [row.documentId, Number(row.count)]));
    const rows = await db
      .select()
      .from(documents)
      .where(visibleDocumentsFilter(user.id))
      .orderBy(desc(documents.createdAt));
    return Response.json({
      documents: rows
        .filter((row) => !["uploading", "deleting"].includes(row.status))
        .map((row) => ({
          processedChunks: row.processedChunks,
          totalChunks: row.totalChunks,
          id: row.id,
          title: row.title,
          mime: row.mime,
          sizeBytes: row.sizeBytes,
          status: row.status,
          error: row.error,
          pageCount: row.pageCount,
          chunkCount: countById.get(row.id) ?? 0,
          demo: row.isDemoCorpus,
          createdAt: row.createdAt.toISOString(),
        })),
    });
  } catch {
    return jsonError(503, "database_unavailable", "База документов ещё поднимается. Обновите страницу.");
  }
});
