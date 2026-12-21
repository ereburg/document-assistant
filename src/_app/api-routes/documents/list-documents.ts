import { desc, sql } from "drizzle-orm";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    try {
      await ensureDatabase();
      const auth = await requireApiUser(request);
      if (auth.response) return auth.response;
      const db = getDb();
      const counts = await db
        .select({ documentId: chunks.documentId, count: sql<number>`count(*)::int` })
        .from(chunks)
        .groupBy(chunks.documentId);
      const countById = new Map(counts.map((row) => [row.documentId, Number(row.count)]));
      const rows = await db
        .select()
        .from(documents)
        .where(visibleDocumentsFilter(auth.user.id))
        .orderBy(desc(documents.createdAt));
      return Response.json({
        documents: rows.map((row) => ({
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
}
