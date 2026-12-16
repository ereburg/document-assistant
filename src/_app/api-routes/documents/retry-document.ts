import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { processDocument } from "@/server/ingest/process";
import { currentRequestId, withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { jsonError } from "../lib/json-error";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const sessionId = await getSessionId();
    const db = getDb();
    await db.delete(chunks).where(eq(chunks.documentId, parsed.data.id));
    const updated = await db
      .update(documents)
      .set({ status: "queued", error: null })
      .where(and(eq(documents.id, parsed.data.id), eq(documents.sessionId, sessionId), eq(documents.status, "failed")))
      .returning({ id: documents.id });
    if (updated.length === 0) return jsonError(404, "not_found", "Повторить можно только свой документ со статусом «ошибка».");
    const requestId = currentRequestId() ?? parsed.data.id;
    after(() => processDocument(parsed.data.id, requestId));
    return Response.json({ id: parsed.data.id, status: "queued" });
  });
}
