import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const db = getDb();
    const [document] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, parsed.data.id), visibleDocumentsFilter(auth.user.id)));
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
      .where(and(eq(chunks.documentId, document.id), eq(chunks.userId, document.userId)))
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
        demo: document.isDemoCorpus,
        createdAt: document.createdAt.toISOString(),
      },
      chunks: fragmentRows,
    });
  });
}
