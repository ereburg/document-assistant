import { and, desc, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { documents } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { detectDocumentKind } from "@/lib/ingest/detect";
import { processDocument } from "@/lib/ingest/process";
import { saveUpload } from "@/lib/ingest/storage";
import { logger } from "@/lib/logger";
import { currentRequestId, withRequest } from "@/lib/request-context";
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
      .where(inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]))
      .orderBy(desc(documents.createdAt));
    return Response.json({
      documents: rows.map((row) => ({
        ...row,
        demo: row.sessionId === DEMO_SESSION_ID,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  });
}

export async function POST(request: Request) {
  return withRequest(request, async () => {
    try {
      const sessionId = await getSessionId();
      const env = getEnv();
      const form = await request.formData();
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
      const title = z.string().min(1).max(300).parse(file.name || "document");
      const detected = detectDocumentKind(bytes, title);
      if (!detected) return Response.json({ error: MAX_ERROR }, { status: 415 });

      const id = crypto.randomUUID();
      await saveUpload(id, bytes);
      await getDb().insert(documents).values({
        id,
        sessionId,
        title,
        mime: detected.mime,
        sizeBytes: bytes.byteLength,
        status: "queued",
      });
      const requestId = currentRequestId() ?? id;
      after(() => processDocument(id, requestId));
      logger.info({ documentId: id, mime: detected.mime, bytes: bytes.byteLength }, "document queued");
      return Response.json({ id, status: "queued" }, { status: 201 });
    } catch (error) {
      logger.error({ err: error }, "document upload failed");
      const message = error instanceof Error ? error.message : "Не удалось принять файл";
      return Response.json({ error: message }, { status: 400 });
    }
  });
}

export async function DELETE(request: Request) {
  return withRequest(request, async () => {
    try {
      const sessionId = await getSessionId();
      const body = z.object({ id: z.string().uuid() }).parse(await request.json());
      const removed = await getDb()
        .delete(documents)
        .where(and(eq(documents.id, body.id), eq(documents.sessionId, sessionId)))
        .returning({ id: documents.id });
      if (removed.length === 0) return Response.json({ error: "Документ не найден" }, { status: 404 });
      return Response.json({ ok: true });
    } catch {
      return Response.json({ error: "Не удалось удалить документ" }, { status: 400 });
    }
  });
}
