import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { documentMutationDecision } from "@/server/documents/access";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { deleteUpload } from "@/server/ingest/storage";
import { logger } from "@/server/observability/logger";
import { withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { jsonError } from "../lib/json-error";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const sessionId = await getSessionId();
    const db = getDb();
    const [document] = await db
      .select({ sessionId: documents.sessionId })
      .from(documents)
      .where(eq(documents.id, parsed.data.id))
      .limit(1);
    const decision = documentMutationDecision(document ?? null, sessionId, "delete");
    if (!decision.ok) return jsonError(decision.status, decision.code, decision.message);
    const removed = await db
      .delete(documents)
      .where(and(eq(documents.id, parsed.data.id), eq(documents.sessionId, sessionId)))
      .returning({ id: documents.id });
    if (removed.length === 0) return jsonError(404, "not_found", "Документ не найден");
    await deleteUpload(parsed.data.id);
    logger.info({ documentId: parsed.data.id }, "document deleted");
    return Response.json({ ok: true });
  });
}
