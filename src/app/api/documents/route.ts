import { documentList } from "@/lib/contracts";
import { boundedBody, BodyTooLarge } from "@/lib/body";
import { and, desc, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { documents } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { detectDocumentKind } from "@/lib/ingest/detect";
import { deleteDocument, enqueueDocument } from "@/lib/ingest/queue";
import { assertWithinDailyLimit, DailyLimitError } from "@/lib/llm/usage";
import { logger } from "@/lib/logger";
import { withRequest } from "@/lib/request-context";
import { getSessionId } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_ERROR = "Нужен PDF, DOCX или Markdown до лимита загрузки";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    const sessionId = await getSessionId();
    const rows = await getDb()
      .select()
      .from(documents)
      .where(
        and(
          inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
          notInArray(documents.status, ["uploading", "deleting"]),
        ),
      )
      .orderBy(desc(documents.createdAt));
    return Response.json(
      documentList.parse({
        maxBytes: getEnv().MAX_UPLOAD_BYTES,
        documents: rows.map((row) => ({
          id: row.id,
          title: row.title,
          status: row.status,
          error: row.error,
          processedChunks: row.processedChunks,
          totalChunks: row.totalChunks,
          pageCount: row.mime === "application/pdf" ? row.pageCount : null,
          sizeBytes: row.sizeBytes,
          mime: row.mime,
          demo: row.sessionId === DEMO_SESSION_ID,
          createdAt: row.createdAt.toISOString(),
        })),
      }),
    );
  });
}

export async function POST(request: Request) {
  return withRequest(request, async () => {
    try {
      const sessionId = await getSessionId();
      const env = getEnv();
      const form = await (await boundedBody(request, env.MAX_UPLOAD_BYTES + 65536)).formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return Response.json({ error: "Файл не передан" }, { status: 400 });
      }
      if (file.size <= 0 || file.size > env.MAX_UPLOAD_BYTES) {
        return Response.json({ error: "Файл пустой или больше разрешённого размера" }, { status: 413 });
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength > env.MAX_UPLOAD_BYTES) {
        return Response.json({ error: "Файл больше разрешённого размера" }, { status: 413 });
      }
      const title = z
        .string()
        .min(1)
        .max(300)
        .parse(file.name || "document");
      const detected = detectDocumentKind(bytes, title);
      if (!detected) return Response.json({ error: MAX_ERROR }, { status: 415 });

      await assertWithinDailyLimit(sessionId);
      const id = crypto.randomUUID();
      await enqueueDocument({ id, sessionId, title, mime: detected.mime }, bytes);
      logger.info({ documentId: id, mime: detected.mime, bytes: bytes.byteLength }, "document queued");
      return Response.json({ id, status: "queued" }, { status: 201 });
    } catch (error) {
      if (error instanceof BodyTooLarge)
        return Response.json({ error: "Файл слишком большой" }, { status: 413 });
      if (error instanceof DailyLimitError) return Response.json({ error: error.message }, { status: 429 });
      logger.error("document upload failed");
      return Response.json(
        { error: "Не удалось принять файл" },
        { status: error instanceof z.ZodError ? 400 : 503 },
      );
    }
  });
}

export async function DELETE(request: Request) {
  return withRequest(request, async () => {
    try {
      const sessionId = await getSessionId();
      const payload = await boundedBody(request, 4096)
        .then((body) => body.json())
        .catch(() => null);
      const body = z.object({ id: z.string().uuid() }).parse(payload);
      const removed = await deleteDocument(body.id, sessionId);
      if (!removed) return Response.json({ error: "Документ не найден" }, { status: 404 });
      return Response.json({ ok: true });
    } catch (error) {
      return Response.json(
        { error: "Не удалось удалить документ" },
        { status: error instanceof z.ZodError ? 400 : 503 },
      );
    }
  });
}
