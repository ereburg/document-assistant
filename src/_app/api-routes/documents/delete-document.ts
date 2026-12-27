import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { documentMutationDecision } from "@/server/documents/access";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { deleteUpload } from "@/server/ingest/storage";
import { logger } from "@/server/observability/logger";
import { jsonError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().uuid() });

export const DELETE = withApiUser(async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const parsed = paramsSchema.safeParse(await context.params);
  if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
  const db = getDb();
  const [document] = await db
    .select({ userId: documents.userId, isDemoCorpus: documents.isDemoCorpus })
    .from(documents)
    .where(eq(documents.id, parsed.data.id))
    .limit(1);
  const decision = documentMutationDecision(document ?? null, user.id, "delete");
  if (!decision.ok) return jsonError(decision.status, decision.code, decision.message);
  const removed = await db
    .delete(documents)
    .where(
      and(eq(documents.id, parsed.data.id), eq(documents.userId, user.id), eq(documents.isDemoCorpus, false)),
    )
    .returning({ id: documents.id });
  if (removed.length === 0) return jsonError(404, "not_found", "Документ не найден");
  await deleteUpload(parsed.data.id);
  logger.info({ documentId: parsed.data.id }, "document deleted");
  return Response.json({ ok: true });
});
