import { after } from "next/server";
import { z } from "zod";
import { MAX_USER_DOCUMENTS, sessionDocumentRoom } from "@/shared/config/limits";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { getEnv } from "@/server/config/env";
import { announcedBody } from "@/server/ingest/body-limit";
import { detectDocumentKind } from "@/server/ingest/detect";
import { processDocument } from "@/server/ingest/process";
import { BodyTooLargeError, InvalidUploadFormError, readUploadForm } from "@/server/ingest/read-upload-form";
import { saveUpload } from "@/server/ingest/storage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { isPayloadTooLarge, payloadTooLargeMessage } from "@/server/observability/humanize";
import { currentRequestId, withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { assertWithinDailyLimit, DailyLimitError } from "@/server/llm/usage";
import { storedDocumentCount } from "@/server/documents/stored-count";
import { takePersistentQuota } from "@/server/session/upload-quota";
import { takeVisitorBudget, visitorAddressKey } from "@/server/session/visitor-budget";
import { jsonError } from "../lib/json-error";

const TYPE_ERROR = "Нужен PDF, DOCX или Markdown до 10 МБ";

export async function POST(request: Request) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const env = getEnv();
    const announced = announcedBody(request.headers.get("content-length"), env.MAX_UPLOAD_BYTES);
    // Hosted proxies often drop Content-Length and forward a chunked body.
    // Size is enforced while the stream is read, so a missing header is not a format error.
    if (announced === "too_large") return jsonError(413, "payload_too_large", payloadTooLargeMessage());
    try {
      const sessionId = await getSessionId();
      if (sessionId === DEMO_SESSION_ID) return jsonError(403, "demo_readonly", "Демо-корпус только для чтения.");
      try {
        await assertWithinDailyLimit(sessionId);
      } catch (error) {
        if (error instanceof DailyLimitError) return jsonError(429, "daily_limit", error.message);
        throw error;
      }
      const room = sessionDocumentRoom(await storedDocumentCount(sessionId));
      if (!room.ok) return jsonError(429, "session_document_limit", room.message);
      const address = visitorAddressKey(request.headers);
      const budget = takeVisitorBudget(address, "upload");
      if (!budget.ok) return jsonError(429, "rate_limit", budget.message);
      const persisted = await takePersistentQuota("upload", address, MAX_USER_DOCUMENTS);
      if (!persisted) return jsonError(429, "rate_limit", `С этого адреса сегодня можно загрузить не больше ${MAX_USER_DOCUMENTS} файлов. Попробуйте завтра.`);
      const form = await readUploadForm(request, env.MAX_UPLOAD_BYTES);
      const file = form.get("file");
      if (!(file instanceof File)) return jsonError(400, "missing_file", "Файл не передан");
      if (file.size <= 0) return jsonError(400, "empty_file", "Файл пустой. Выберите PDF, DOCX или Markdown.");
      if (file.size > env.MAX_UPLOAD_BYTES) {
        return jsonError(413, "payload_too_large", payloadTooLargeMessage());
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength > env.MAX_UPLOAD_BYTES) return jsonError(413, "payload_too_large", payloadTooLargeMessage());
      const title = z.string().min(1).max(300).parse(file.name || "document");
      const detected = detectDocumentKind(bytes, title);
      if (!detected) return jsonError(415, "unsupported_type", TYPE_ERROR);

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
      logger.error(safeErrorFields(error), "document upload failed");
      if (error instanceof BodyTooLargeError || isPayloadTooLarge(error)) {
        return jsonError(413, "payload_too_large", payloadTooLargeMessage());
      }
      if (error instanceof InvalidUploadFormError) {
        return jsonError(400, "invalid_form", "Не удалось прочитать файл. Отправьте PDF, DOCX или Markdown ещё раз.");
      }
      if (error instanceof z.ZodError) return jsonError(400, "bad_filename", "Некорректное имя файла.");
      return jsonError(400, "upload_failed", "Не удалось принять файл. Попробуйте ещё раз.");
    }
  });
}
