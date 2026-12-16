import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabase } from "@/server/db/bootstrap";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { jsonError } from "../lib/json-error";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const sessionId = await getSessionId();
    const db = getDb();
    const [document] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, parsed.data.id), inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID])));
    if (!document) return jsonError(404, "not_found", "Документ не найден");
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
      .where(eq(chunks.documentId, document.id))
      .orderBy(asc(chunks.idx));
    return Response.json({
      document: {
        id: document.id,
        title: document.title,
        mime: document.mime,
        sizeBytes: document.sizeBytes,
        status: document.status,
        error: document.error,
        pageCount: document.pageCount,
        demo: document.sessionId === DEMO_SESSION_ID,
        createdAt: document.createdAt.toISOString(),
      },
      chunks: fragmentRows,
    });
  });
}
