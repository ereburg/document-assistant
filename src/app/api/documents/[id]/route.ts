import { retryDocument } from "@/lib/ingest/queue";
import { assertWithinDailyLimit, DailyLimitError } from "@/lib/llm/usage";
import { documentDetail } from "@/lib/contracts";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { chunks, documents, ocrPages } from "@/lib/db/schema";
import { withRequest } from "@/lib/request-context";
import { getSessionId } from "@/lib/session";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return Response.json({ error: "Некорректный идентификатор" }, { status: 400 });
    const sessionId = await getSessionId();
    const db = getDb();
    const [document] = await db
      .select()
      .from(documents)
      .where(
        and(eq(documents.id, parsed.data.id), inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID])),
      );
    if (!document || document.status === "deleting" || document.status === "uploading")
      return Response.json({ error: "Документ не найден" }, { status: 404 });
    const fragmentRows =
      document.status !== "ready"
        ? []
        : await db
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
    const scans =
      document.mime === "application/pdf" && document.status === "ready"
        ? await db.select({ page: ocrPages.page }).from(ocrPages).where(eq(ocrPages.documentId, document.id))
        : [];
    return Response.json(
      documentDetail.parse({
        ocrPages: scans.map((row) => row.page),
        document: {
          id: document.id,
          title: document.title,
          status: document.status,
          error: document.error,
          processedChunks: document.processedChunks,
          totalChunks: document.totalChunks,
          originalPdf: document.mime === "application/pdf",
          sizeBytes: document.sizeBytes,
          mime: document.mime,
          pageCount: document.mime === "application/pdf" ? document.pageCount : null,
          demo: document.sessionId === DEMO_SESSION_ID,
          createdAt: document.createdAt.toISOString(),
        },
        chunks: fragmentRows,
      }),
    );
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return Response.json({ error: "Некорректный идентификатор" }, { status: 400 });
    const sessionId = await getSessionId();
    try {
      await assertWithinDailyLimit(sessionId);
      const queued = await retryDocument(parsed.data.id, sessionId);
      return queued
        ? Response.json({ status: "queued" }, { status: 202 })
        : Response.json({ error: "Документ недоступен для повтора" }, { status: 409 });
    } catch (error) {
      if (error instanceof DailyLimitError) return Response.json({ error: error.message }, { status: 429 });
      return Response.json({ error: "Не удалось повторить обработку" }, { status: 503 });
    }
  });
}
