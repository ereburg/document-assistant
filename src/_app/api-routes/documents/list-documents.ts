import { desc, inArray, sql } from "drizzle-orm";
import { ensureDatabase } from "@/server/db/bootstrap";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { jsonError } from "../lib/json-error";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    try {
    await ensureDatabase();
    const sessionId = await getSessionId();
    const db = getDb();
    const counts = await db
      .select({ documentId: chunks.documentId, count: sql<number>`count(*)::int` })
      .from(chunks)
      .groupBy(chunks.documentId);
    const countById = new Map(counts.map((row) => [row.documentId, Number(row.count)]));
    const rows = await db
      .select()
      .from(documents)
      .where(inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]))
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
        demo: row.sessionId === DEMO_SESSION_ID,
        createdAt: row.createdAt.toISOString(),
      })),
    });
    } catch {
      return jsonError(503, "database_unavailable", "База документов ещё поднимается. Обновите страницу.");
    }
  });
}
