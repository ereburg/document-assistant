import { and, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { documentMutationDecision, type AccessDecision } from "@/server/documents/access";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { processDocument } from "@/server/ingest/process";
import { currentRequestId } from "@/server/observability/request-context";
import { takeActorRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().uuid() });

class RetryRejected extends Error {
  constructor(readonly decision: AccessDecision & { ok: false }) {
    super(decision.message);
  }
}

export const POST = withApiUser(async (request, user, context: { params: Promise<{ id: string }> }) => {
  const limited = await takeActorRateLimit(request.headers, user.id, "document_retry");
  if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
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
      if (document?.isDemoCorpus) {
        throw new RetryRejected({
          ok: false,
          status: 403,
          code: "demo_readonly",
          message: "Демо-корпус только для чтения.",
        });
      }
      const decision = documentMutationDecision(document ?? null, user.id, "retry");
      if (!decision.ok) throw new RetryRejected(decision);
      await tx.delete(chunks).where(and(eq(chunks.documentId, parsed.data.id), eq(chunks.userId, user.id)));
      const updated = await tx
        .update(documents)
        .set({
          status: "queued",
          error: null,
          attempts: 0,
          claimId: null,
          availableAt: new Date(),
          processedChunks: 0,
          totalChunks: null,
        })
        .where(
          and(
            eq(documents.id, parsed.data.id),
            eq(documents.userId, user.id),
            inArray(documents.status, ["failed", "queued"]),
            eq(documents.isDemoCorpus, false),
          ),
        )
        .returning({ id: documents.id });
      if (updated.length === 0) {
        throw new RetryRejected({
          ok: false,
          status: 404,
          code: "not_found",
          message: "Повторить можно только свой документ со статусом «ошибка» или «в очереди».",
        });
      }
    });
  } catch (error) {
    if (error instanceof RetryRejected)
      return jsonError(error.decision.status, error.decision.code, error.decision.message);
    throw error;
  }
  const requestId = currentRequestId() ?? parsed.data.id;
  after(async () => {
    await processDocument(parsed.data.id, requestId);
  });
  return Response.json({ id: parsed.data.id, status: "queued" });
});
