import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { documentMutationDecision } from "@/server/documents/access";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { deleteUpload } from "@/server/ingest/storage";
import { logger } from "@/server/observability/logger";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const db = getDb();
    const [document] = await db
      .select({ userId: documents.userId, isDemoCorpus: documents.isDemoCorpus })
      .from(documents)
      .where(eq(documents.id, parsed.data.id))
      .limit(1);
    const decision = documentMutationDecision(document ?? null, auth.user.id, "delete");
    if (!decision.ok) return jsonError(decision.status, decision.code, decision.message);
    const removed = await db
      .delete(documents)
      .where(and(eq(documents.id, parsed.data.id), eq(documents.userId, auth.user.id), eq(documents.isDemoCorpus, false)))
      .returning({ id: documents.id });
    if (removed.length === 0) return jsonError(404, "not_found", "Документ не найден");
    await deleteUpload(parsed.data.id);
    logger.info({ documentId: parsed.data.id }, "document deleted");
    return Response.json({ ok: true });
  });
}
