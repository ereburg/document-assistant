import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { documentMutationDecision, type AccessDecision } from "@/server/documents/access";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { processDocument } from "@/server/ingest/process";
import { currentRequestId, withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().uuid() });

class RetryRejected extends Error {
  constructor(readonly decision: AccessDecision & { ok: false }) {
    super(decision.message);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const db = getDb();
    try {
      await db.transaction(async (tx) => {
        const [document] = await tx
          .select({ userId: documents.userId, isDemoCorpus: documents.isDemoCorpus, status: documents.status })
          .from(documents)
          .where(eq(documents.id, parsed.data.id))
          .limit(1);
        const decision = documentMutationDecision(document ?? null, auth.user.id, "retry");
        if (!decision.ok) throw new RetryRejected(decision);
        await tx.delete(chunks).where(and(eq(chunks.documentId, parsed.data.id), eq(chunks.userId, auth.user.id)));
        const updated = await tx
          .update(documents)
          .set({ status: "queued", error: null })
          .where(and(eq(documents.id, parsed.data.id), eq(documents.userId, auth.user.id), eq(documents.status, "failed"), eq(documents.isDemoCorpus, false)))
          .returning({ id: documents.id });
        if (updated.length === 0) {
          throw new RetryRejected({ ok: false, status: 404, code: "not_found", message: "Повторить можно только свой документ со статусом «ошибка»." });
        }
      });
    } catch (error) {
      if (error instanceof RetryRejected) return jsonError(error.decision.status, error.decision.code, error.decision.message);
      throw error;
    }
    const requestId = currentRequestId() ?? parsed.data.id;
    after(() => processDocument(parsed.data.id, requestId));
    return Response.json({ id: parsed.data.id, status: "queued" });
  });
}
